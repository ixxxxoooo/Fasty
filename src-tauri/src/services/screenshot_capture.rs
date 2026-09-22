// @author ixxxxoooo
//! 截图执行统一放在阻塞工作线程：遮罩内完成框选 / 选窗 / 原地标注，确认后直接产出 PNG；
//! 禁止并发捕获。遮罩动作（钉图 / 另存）经回调桥回 Rust 侧处理。
use crate::services::content_geometry::{anchor_from_drag, ContentAnchor};
use std::{
    collections::HashMap,
    ffi::{c_char, CString},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex, OnceLock,
    },
};

static CAPTURING: AtomicBool = AtomicBool::new(false);

struct CaptureGuard;
impl Drop for CaptureGuard {
    fn drop(&mut self) {
        CAPTURING.store(false, Ordering::Release);
    }
}

/// 遮罩模式：区域 / 窗口 / 全屏（与 native 的 `FASTY_CAPTURE_MODE_*` 对齐）
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CaptureMode {
    Area,
    Window,
    Fullscreen,
}

impl CaptureMode {
    pub fn as_ffi(self) -> i32 {
        match self {
            CaptureMode::Area => 0,
            CaptureMode::Window => 1,
            CaptureMode::Fullscreen => 2,
        }
    }
}

/// 原地标注工具栏文案（跟随界面语言；原生侧缺键时回退中文）。
pub fn annotate_labels() -> String {
    let zh = crate::services::settings_service::get_setting("language")
        .as_deref()
        .map(|value| value.starts_with("zh"))
        .unwrap_or(true);
    let pairs: &[(&str, &str, &str)] = &[
        ("tool.select", "Select / move selection (V)", "选择 / 移动选区 (V)"),
        ("tool.rectangle", "Rectangle (R)", "矩形 (R)"),
        ("tool.ellipse", "Ellipse (O)", "椭圆 (O)"),
        ("tool.arrow", "Arrow (A)", "箭头 (A)"),
        ("tool.line", "Line (L)", "直线 (L)"),
        ("tool.pen", "Pen (P)", "画笔 (P)"),
        ("tool.highlight", "Highlighter (H)", "荧光笔 (H)"),
        ("tool.spotlight", "Spotlight (S)", "聚光灯 (S)"),
        ("tool.pixelate", "Pixelate (M)", "马赛克 (M)"),
        ("tool.blur", "Blur (B)", "模糊 (B)"),
        ("tool.text", "Text (T)", "文字 (T)"),
        ("tool.counter", "Counter (N)", "序号 (N)"),
        ("tool.eraser", "Eraser (E)", "橡皮 (E)"),
        ("tool.crop", "Crop (C)", "裁剪 (C)"),
        ("action.undo", "Undo (⌘Z)", "撤销 (⌘Z)"),
        ("action.redo", "Redo (⇧⌘Z)", "重做 (⇧⌘Z)"),
        ("action.save", "Save as (⌘S)", "保存 (⌘S)"),
        ("action.pin", "Pin to desktop (D)", "钉在桌面 (D)"),
        ("action.cancel", "Close (Esc)", "关闭 (Esc)"),
        ("action.confirm", "Done (↵ / ⌘C)", "完成 (↵ / ⌘C)"),
        ("action.cropApply", "Apply crop (↵)", "完成裁剪 (↵)"),
        ("action.cropCancel", "Cancel crop (Esc)", "放弃裁剪 (Esc)"),
        ("fill.none", "No fill", "不填充"),
        ("fill.translucent", "Translucent fill", "半透明填充"),
        ("fill.solid", "Solid fill", "实心填充"),
        ("arrow.tapered", "Solid arrow", "实心箭头"),
        ("arrow.line", "Thin arrow", "细线箭头"),
        ("corner.square", "Square corners", "直角"),
        ("corner.round", "Rounded corners", "圆角"),
        ("hint.color", "Color", "颜色"),
        ("hint.textPlaceholder", "Type text", "输入文字"),
    ];
    let map: serde_json::Map<String, serde_json::Value> = pairs
        .iter()
        .map(|(key, en, cn)| (key.to_string(), serde_json::json!(if zh { cn } else { en })))
        .collect();
    serde_json::Value::Object(map).to_string()
}

/// 截图产物：路径 + 可选内容锚点 + 会话 id（供浮窗卡片回到原地编辑）
#[derive(Clone, Debug)]
pub struct CapturedImage {
    pub path: PathBuf,
    pub anchor: Option<ContentAnchor>,
    pub session_id: Option<String>,
}

/// 遮罩内触发的动作（原生主线程回调 → Rust 异步处理）
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum OverlayAction {
    /// 工具栏「钉在桌面」
    Pin(String),
    /// 工具栏「保存」另存完成
    Saved(String),
}

type ActionSink = Box<dyn Fn(OverlayAction) + Send + Sync + 'static>;

fn action_sinks() -> &'static Mutex<HashMap<String, ActionSink>> {
    static SINKS: OnceLock<Mutex<HashMap<String, ActionSink>>> = OnceLock::new();
    SINKS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// 正在原地编辑的会话：编辑期间卡片可能被关掉，但遮罩还能点「钉在桌面 / 保存」，
/// 因此动作接收方要留到编辑结束再摘。
fn editing_sessions() -> &'static Mutex<std::collections::HashSet<String>> {
    static EDITING: OnceLock<Mutex<std::collections::HashSet<String>>> = OnceLock::new();
    EDITING.get_or_init(|| Mutex::new(std::collections::HashSet::new()))
}

/// 标记会话进入原地编辑。
pub fn mark_session_editing(identifier: &str) {
    if identifier.is_empty() {
        return;
    }
    editing_sessions()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(identifier.to_string());
}

/// 标记会话编辑结束（确认或取消）。
pub fn clear_session_editing(identifier: &str) {
    editing_sessions()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(identifier);
}

/// 会话是否正在原地编辑。
pub fn is_session_editing(identifier: &str) -> bool {
    editing_sessions()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .contains(identifier)
}

fn annotate_waiters() -> &'static Mutex<HashMap<String, tokio::sync::oneshot::Sender<i32>>> {
    static WAITERS: OnceLock<Mutex<HashMap<String, tokio::sync::oneshot::Sender<i32>>>> =
        OnceLock::new();
    WAITERS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// 登记会话的遮罩动作处理器（会话存续期间一直有效）。
pub fn set_action_sink(identifier: &str, sink: ActionSink) {
    if identifier.is_empty() {
        return;
    }
    action_sinks()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(identifier.to_string(), sink);
}

/// 会话结束后摘掉动作处理器。
pub fn clear_action_sink(identifier: &str) {
    action_sinks()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(identifier);
}

#[cfg(target_os = "macos")]
fn read_c_string(ptr: *const c_char) -> Option<String> {
    if ptr.is_null() {
        return None;
    }
    unsafe { std::ffi::CStr::from_ptr(ptr) }
        .to_str()
        .ok()
        .map(str::to_string)
}

/// 原生遮罩回调入口（主线程）：只做转发，绝不阻塞。
#[cfg(target_os = "macos")]
extern "C" fn capture_action_bridge(
    identifier: *const c_char,
    action: *const c_char,
    path: *const c_char,
) {
    let Some(identifier) = read_c_string(identifier) else {
        return;
    };
    let Some(action) = read_c_string(action) else {
        return;
    };
    let path = read_c_string(path).unwrap_or_default();
    log::info!("[FastyCapture] action={action} id={identifier}");

    match action.as_str() {
        "done" | "cancelled" | "failed" => {
            let status = match action.as_str() {
                "done" => 0,
                "cancelled" => 1,
                _ => 2,
            };
            let waiter = annotate_waiters()
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(&identifier);
            if let Some(sender) = waiter {
                let _ = sender.send(status);
            }
        }
        "pin" | "saved" => {
            let event = if action == "pin" {
                OverlayAction::Pin(path)
            } else {
                OverlayAction::Saved(path)
            };
            let guard = action_sinks().lock().unwrap_or_else(|e| e.into_inner());
            match guard.get(&identifier) {
                Some(handler) => handler(event),
                None => log::warn!("[FastyCapture] 动作无接收方：{action} id={identifier}"),
            }
        }
        _ => {}
    }
}

pub fn unique_image_path(directory: &Path) -> PathBuf {
    directory.join(format!("screenshot_{}.png", uuid::Uuid::new_v4()))
}

/// 冻结遮罩 + 原地标注（阻塞在工作线程，直到用户确认 / 取消）。
pub async fn capture(
    mode: CaptureMode,
    path: PathBuf,
    session_id: Option<String>,
) -> Result<CapturedImage, String> {
    if CAPTURING
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("A screenshot is already in progress".into());
    }
    let guard = CaptureGuard;
    let session_for_call = session_id.clone();
    let path_for_call = path.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        capture_blocking(mode, &path_for_call, session_for_call)
    })
    .await
    .map_err(|e| format!("Screenshot worker failed: {e}"))??;

    Ok(CapturedImage {
        path,
        anchor: result,
        session_id,
    })
}

#[cfg(target_os = "macos")]
fn capture_blocking(
    mode: CaptureMode,
    path: &Path,
    session_id: Option<String>,
) -> Result<Option<ContentAnchor>, String> {
    let path_c = CString::new(path.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
    let session_c = match session_id.as_deref() {
        Some(id) if !id.is_empty() => Some(CString::new(id).map_err(|e| e.to_string())?),
        _ => None,
    };
    let labels_c = CString::new(annotate_labels()).map_err(|e| e.to_string())?;
    let mut x = 0.0_f64;
    let mut y = 0.0_f64;
    let mut w = 0.0_f64;
    let mut h = 0.0_f64;
    log::info!("Screenshot overlay started: {mode:?}");
    let status = unsafe {
        fasty_capture_overlay(
            path_c.as_ptr(),
            mode.as_ffi(),
            session_c.as_ref().map_or(std::ptr::null(), |id| id.as_ptr()),
            labels_c.as_ptr(),
            capture_action_bridge,
            &mut x,
            &mut y,
            &mut w,
            &mut h,
        )
    };
    match status {
        0 => {
            if !path.is_file() {
                return Err("Screenshot overlay produced no file".into());
            }
            let anchor = anchor_from_drag((x, y), (x + w, y + h))
                .ok_or_else(|| "Selection too small / 选区过小".to_string())?;
            log::info!(
                "Screenshot overlay ok: anchor=({x:.1},{y:.1} {w:.1}x{h:.1}) path={}",
                path.display()
            );
            Ok(Some(anchor))
        }
        1 => Err("用户取消截图或截图失败 / Screenshot cancelled or failed".into()),
        _ => Err("Screen capture failed; check Screen Recording permission".into()),
    }
}

#[cfg(not(target_os = "macos"))]
fn capture_blocking(
    mode: CaptureMode,
    path: &Path,
    session_id: Option<String>,
) -> Result<Option<ContentAnchor>, String> {
    let _ = (mode, session_id);
    let args: &[&str] = match mode {
        CaptureMode::Area => &["-i", "-s", "-x"],
        CaptureMode::Window => &["-i", "-w", "-x"],
        CaptureMode::Fullscreen => &["-m", "-x"],
    };
    let output = std::process::Command::new("/usr/sbin/screencapture")
        .args(args)
        .arg(path)
        .output()
        .map_err(|e| format!("Could not start system screenshot: {e}"))?;
    if output.status.success() && path.is_file() {
        return Ok(None);
    }
    Err("用户取消截图或截图失败 / Screenshot cancelled or failed".into())
}

/// 重新进入某会话的原地编辑（异步，原生侧接续推进）。
pub fn session_edit(identifier: &str) -> Result<(), String> {
    if identifier.is_empty() {
        return Err("Missing screenshot session id".into());
    }
    mark_session_editing(identifier);
    #[cfg(target_os = "macos")]
    {
        let id = CString::new(identifier).map_err(|e| e.to_string())?;
        let status = unsafe { fasty_capture_session_edit(id.as_ptr()) };
        if status != 0 {
            return Err("Screenshot session is no longer available".into());
        }
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err("Screenshot session edit requires macOS".into())
    }
}

/// 释放会话（浮窗关闭 / 超时 / 钉图后）。
pub fn session_release(identifier: &str) {
    // 编辑中释放会话（例如卡片被关掉）时保留动作接收方：遮罩里还能点「钉在桌面」，
    // 丢掉接收方会让这个按钮静默失效。编辑结束时会一并清理。
    if is_session_editing(identifier) {
        log::info!("[FastyCapture] 会话编辑中，暂留动作接收方 id={identifier}");
    } else {
        clear_action_sink(identifier);
    }
    if identifier.is_empty() {
        return;
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(id) = CString::new(identifier) {
            unsafe { fasty_capture_session_release(id.as_ptr()) };
        }
    }
}

/// 释放全部会话（退出前清场）。
pub fn release_all_sessions() {
    {
        let mut sinks = action_sinks().lock().unwrap_or_else(|e| e.into_inner());
        sinks.clear();
    }
    {
        let mut editing = editing_sessions().lock().unwrap_or_else(|e| e.into_inner());
        editing.clear();
    }
    #[cfg(target_os = "macos")]
    unsafe {
        fasty_capture_session_release_all();
    }
}

/// 对磁盘上已有图片开原地标注（历史记录 / 钉图重编辑）。
///
/// `anchor` 为画面在屏幕上的位置（Cocoa 点）：给了就原位铺开遮罩（钉图重编辑），
/// 不给则居中适配到鼠标所在屏（历史记录重编辑）。
/// 返回 `Ok(Some(path))`：已确认并写出产物；`Ok(None)`：用户取消。
pub async fn annotate_file(
    input: &Path,
    output: &Path,
    identifier: &str,
    anchor: Option<ContentAnchor>,
) -> Result<Option<PathBuf>, String> {
    if !input.is_file() {
        return Err("Image file not found".into());
    }
    let (sender, receiver) = tokio::sync::oneshot::channel();
    annotate_waiters()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(identifier.to_string(), sender);

    #[cfg(target_os = "macos")]
    {
        let input_c = CString::new(input.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
        let output_c =
            CString::new(output.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
        let id_c = CString::new(identifier).map_err(|e| e.to_string())?;
        let labels_c = CString::new(annotate_labels()).map_err(|e| e.to_string())?;
        let anchor_values: Option<[f64; 4]> =
            anchor.map(|a| [a.x, a.y, a.width, a.height]);
        let anchor_ptr = anchor_values
            .as_ref()
            .map_or(std::ptr::null(), |values| values.as_ptr());
        let status = unsafe {
            fasty_capture_annotate_file(
                input_c.as_ptr(),
                output_c.as_ptr(),
                id_c.as_ptr(),
                labels_c.as_ptr(),
                anchor_ptr,
                capture_action_bridge,
            )
        };
        if status != 0 {
            annotate_waiters()
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(identifier);
            return Err("Could not start image annotation".into());
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (input, output, anchor);
        annotate_waiters()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(identifier);
        return Err("Image annotation requires macOS".into());
    }

    match receiver.await {
        Ok(0) => Ok(Some(output.to_path_buf())),
        Ok(1) => Ok(None),
        Ok(_) => Err("Image annotation failed".into()),
        Err(_) => Err("Image annotation was interrupted".into()),
    }
}

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_capture_overlay(
        output_path: *const c_char,
        mode: i32,
        identifier: *const c_char,
        labels_json: *const c_char,
        callback: extern "C" fn(*const c_char, *const c_char, *const c_char),
        out_x: *mut f64,
        out_y: *mut f64,
        out_w: *mut f64,
        out_h: *mut f64,
    ) -> i32;
    fn fasty_capture_session_edit(identifier: *const c_char) -> i32;
    fn fasty_capture_session_release(identifier: *const c_char);
    fn fasty_capture_session_release_all();
    fn fasty_capture_annotate_file(
        input_path: *const c_char,
        output_path: *const c_char,
        identifier: *const c_char,
        labels_json: *const c_char,
        anchor_rect: *const f64,
        callback: extern "C" fn(*const c_char, *const c_char, *const c_char),
    ) -> i32;
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 这几个用例都读写全局的「动作接收方 / 编辑中标记」表，必须串行：
    /// `release_all_sessions` 会清空整张表，并发执行会把别的用例的接收方一起清掉。
    static GLOBAL_STATE_LOCK: Mutex<()> = Mutex::new(());

    fn global_state_guard() -> std::sync::MutexGuard<'static, ()> {
        GLOBAL_STATE_LOCK.lock().unwrap_or_else(|e| e.into_inner())
    }

    #[test]
    fn rapid_captures_never_share_a_filename() {
        let dir = Path::new("/tmp");
        let paths: std::collections::HashSet<_> =
            (0..1000).map(|_| unique_image_path(dir)).collect();
        assert_eq!(paths.len(), 1000);
    }

    #[test]
    fn capture_modes_map_to_ffi() {
        assert_eq!(CaptureMode::Area.as_ffi(), 0);
        assert_eq!(CaptureMode::Window.as_ffi(), 1);
        assert_eq!(CaptureMode::Fullscreen.as_ffi(), 2);
    }

    #[test]
    fn annotate_labels_cover_every_tool_and_action() {
        let labels: serde_json::Value = serde_json::from_str(&annotate_labels()).expect("json");
        for key in [
            "tool.select", "tool.rectangle", "tool.ellipse", "tool.arrow", "tool.line",
            "tool.pen", "tool.highlight", "tool.spotlight", "tool.pixelate", "tool.blur",
            "tool.text", "tool.counter", "tool.eraser", "tool.crop",
            "action.undo", "action.redo", "action.save", "action.pin", "action.cancel",
            "action.confirm", "action.cropApply", "action.cropCancel",
        ] {
            assert!(
                labels[key].as_str().is_some_and(|value| !value.is_empty()),
                "缺少工具栏文案: {key}"
            );
        }
    }

    #[test]
    fn release_all_clears_bookkeeping() {
        let _guard = global_state_guard();
        set_action_sink("unit-test-release-all", Box::new(|_action| {}));
        mark_session_editing("unit-test-release-all");
        release_all_sessions();
        assert!(!is_session_editing("unit-test-release-all"));
        assert!(!action_sinks()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains_key("unit-test-release-all"));
    }

    #[test]
    fn editing_flag_roundtrip() {
        let _guard = global_state_guard();
        assert!(!is_session_editing("unit-test-editing"));
        mark_session_editing("unit-test-editing");
        assert!(is_session_editing("unit-test-editing"));
        clear_session_editing("unit-test-editing");
        assert!(!is_session_editing("unit-test-editing"));
    }

    #[test]
    fn editing_session_keeps_action_sink_on_release() {
        let _guard = global_state_guard();
        let received = std::sync::Arc::new(Mutex::new(Vec::<String>::new()));
        let sink_received = received.clone();
        set_action_sink(
            "unit-test-keep-sink",
            Box::new(move |action| {
                sink_received.lock().unwrap_or_else(|e| e.into_inner()).push(format!("{action:?}"));
            }),
        );
        mark_session_editing("unit-test-keep-sink");
        session_release("unit-test-keep-sink");
        // 编辑中释放：接收方必须还在，否则「钉在桌面」会静默失效
        {
            let guard = action_sinks().lock().unwrap_or_else(|e| e.into_inner());
            if let Some(handler) = guard.get("unit-test-keep-sink") {
                handler(OverlayAction::Pin("/tmp/a.png".into()));
            }
        }
        clear_session_editing("unit-test-keep-sink");
        clear_action_sink("unit-test-keep-sink");
        assert_eq!(
            received.lock().unwrap_or_else(|e| e.into_inner()).as_slice(),
            [r#"Pin("/tmp/a.png")"#]
        );
    }

    #[test]
    fn action_sink_registers_and_clears() {
        let _guard = global_state_guard();
        set_action_sink("unit-test-sink", Box::new(|_action| {}));
        assert!(action_sinks()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains_key("unit-test-sink"));
        clear_action_sink("unit-test-sink");
        assert!(!action_sinks()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .contains_key("unit-test-sink"));
    }

    #[test]
    fn action_sink_dispatch_reaches_handler() {
        let _guard = global_state_guard();
        let seen = std::sync::Arc::new(Mutex::new(Vec::<String>::new()));
        let sink_seen = seen.clone();
        set_action_sink(
            "unit-test-dispatch",
            Box::new(move |action| {
                let label = match action {
                    OverlayAction::Pin(path) => format!("pin:{path}"),
                    OverlayAction::Saved(path) => format!("saved:{path}"),
                };
                sink_seen.lock().unwrap_or_else(|e| e.into_inner()).push(label);
            }),
        );
        {
            let guard = action_sinks().lock().unwrap_or_else(|e| e.into_inner());
            if let Some(handler) = guard.get("unit-test-dispatch") {
                handler(OverlayAction::Pin("/tmp/a.png".into()));
            }
        }
        clear_action_sink("unit-test-dispatch");
        assert_eq!(
            seen.lock().unwrap_or_else(|e| e.into_inner()).as_slice(),
            ["pin:/tmp/a.png"]
        );
    }
}
