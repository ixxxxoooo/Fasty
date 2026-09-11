// @author ixxxxoooo
//! 截图工具 API — 区域截图、窗口截图、全屏截图、保存截图

use crate::point_in_monitor;
use crate::services::permission_guard::require_permission;
use tauri::{Manager, Emitter};
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use crate::services::screenshot_capture::{self, CaptureMode};

use crate::commands::db::{db_list_sync, db_put_sync, db_remove_sync};

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_overlay_show(
        cg_image: *mut std::ffi::c_void,
        origin_x: i32,
        origin_y: i32,
        scale: f64,
        frames_json: *const std::ffi::c_char,
        mode: *const std::ffi::c_char,
        callback: extern "C" fn(i32, *const std::ffi::c_char),
    ) -> i32;
}

/// 插件 ID
const PLUGIN_ID: &str = "screenshot";

/// 历史记录键前缀
const HISTORY_PREFIX: &str = "history:";

/// 缩略图最大边长（像素）
const THUMBNAIL_MAX_SIZE: u32 = 200;

/// 截图结果（含文件路径与原始尺寸）
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct CaptureResult {
    pub path: String,
    pub width: u32,
    pub height: u32,
}

/// 截图历史记录
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ScreenshotRecord {
    pub id: String,
    pub path: String,
    /// base64 缩略图（不含 data URL 前缀）
    pub thumbnail: String,
    pub width: u32,
    pub height: u32,
    pub created_at: String,
}

/// 获取截图存储目录 `~/.fasty/screenshots/`
fn screenshot_dir() -> Result<PathBuf, String> {
    let home = dirs::home_dir().ok_or("无法获取用户主目录")?;
    Ok(home.join(".fasty/screenshots"))
}

/// 确保截图目录存在
fn ensure_screenshot_dir() -> Result<PathBuf, String> {
    let dir = screenshot_dir()?;
    fs::create_dir_all(&dir).map_err(|e| format!("创建截图目录失败: {e}"))?;
    Ok(dir)
}

/// 生成带时间戳的截图文件路径
fn new_screenshot_path() -> Result<PathBuf, String> {
    let dir = ensure_screenshot_dir()?;
    Ok(screenshot_capture::unique_image_path(&dir))
}

/// 从 base64 字符串中提取纯 payload（去掉 data URL 前缀）
fn extract_base64_payload(data: &str) -> &str {
    let trimmed = data.trim();
    if let Some(idx) = trimmed.find(',') {
        if trimmed.starts_with("data:") {
            return &trimmed[idx + 1..];
        }
    }
    trimmed
}

/// 将 RGBA 像素数据写入系统剪贴板
fn copy_rgba_to_clipboard(width: u32, height: u32, bytes: Vec<u8>) -> Result<(), String> {
    let img_data = arboard::ImageData {
        width: width as usize,
        height: height as usize,
        bytes: Cow::from(bytes),
    };

    let mut board = arboard::Clipboard::new().map_err(|e| format!("剪贴板初始化失败: {e}"))?;
    board
        .set_image(img_data)
        .map_err(|e| format!("写入剪贴板失败: {e}"))?;

    Ok(())
}

/// 截图完成后写入历史记录、自动复制到剪贴板并返回原始尺寸
fn save_history_record(path: &str, clipboard_version: isize) -> Result<(u32, u32), String> {
    let img = image::open(path).map_err(|e| format!("读取图片失败: {e}"))?;
    let width = img.width();
    let height = img.height();

    // 自动将截图复制到系统剪贴板，方便立即 ⌘V 粘贴
    if crate::services::window_detector::get_pasteboard_change_count() == clipboard_version {
    let rgba = img.to_rgba8();
    if let Err(e) = copy_rgba_to_clipboard(width, height, rgba.into_raw()) {
        log::warn!("自动复制截图到系统剪贴板失败: {e}");
    } else {
        log::info!("截图已成功自动复制到系统剪贴板: {path}");
    }

    }

    let thumb = img.thumbnail(THUMBNAIL_MAX_SIZE, THUMBNAIL_MAX_SIZE);
    let mut png_bytes = Vec::new();
    let mut cursor = std::io::Cursor::new(&mut png_bytes);
    thumb
        .write_to(&mut cursor, image::ImageFormat::Png)
        .map_err(|e| format!("缩略图编码失败: {e}"))?;

    let thumbnail = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
    let id = uuid::Uuid::new_v4().to_string();
    let created_at = chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f").to_string();

    let record = ScreenshotRecord {
        id: id.clone(),
        path: path.to_string(),
        thumbnail,
        width,
        height,
        created_at,
    };

    let value =
        serde_json::to_string(&record).map_err(|e| format!("序列化历史记录失败: {e}"))?;
    db_put_sync(
        None, // 内部系统调用
        PLUGIN_ID.to_string(),
        format!("{HISTORY_PREFIX}{id}"),
        value,
    )?;
    Ok((width, height))
}

/// 有界串行队列避免连续截图并行解码多张大图，失败不阻塞截图展示。
fn queue_history(app: tauri::AppHandle, path: String) {
    type HistoryJob = (tauri::AppHandle, String, isize);
    static QUEUE: std::sync::OnceLock<std::sync::mpsc::SyncSender<HistoryJob>> = std::sync::OnceLock::new();
    let queue = QUEUE.get_or_init(|| {
        let (sender, receiver) = std::sync::mpsc::sync_channel::<HistoryJob>(8);
        std::thread::spawn(move || {
            for (app, path, version) in receiver {
                match save_history_record(&path, version) {
                    Ok(_) => { let _ = app.emit("screenshot-history-updated", ()); },
                    Err(error) => log::warn!("Screenshot history failed: {error}"),
                }
            }
        });
        sender
    });
    if queue.try_send((app, path, crate::services::window_detector::get_pasteboard_change_count())).is_err() { log::warn!("Screenshot history queue is full; captured file remains available"); }
}

/// 系统捕获完成即返回，历史和缩略图在独立队列中处理，不阻塞展示。
async fn capture_and_record(app: tauri::AppHandle, mode: CaptureMode) -> Result<CaptureResult, String> {
    let path = screenshot_capture::capture(mode, new_screenshot_path()?).await?;
    let (width, height) = image::image_dimensions(&path).map_err(|e| e.to_string())?;
    let path_str = path.to_string_lossy().into_owned();
    let background_path = path_str.clone();
    queue_history(app, background_path);

    Ok(CaptureResult { path: path_str, width, height })
}

#[tauri::command]
pub async fn capture_area(app: tauri::AppHandle, plugin_id: Option<String>) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    capture_and_record(app, CaptureMode::Area).await
}

#[tauri::command]
pub async fn capture_fullscreen(app: tauri::AppHandle, plugin_id: Option<String>) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    capture_and_record(app, CaptureMode::Fullscreen).await
}

#[tauri::command]
pub async fn capture_window(app: tauri::AppHandle, plugin_id: Option<String>) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    capture_and_record(app, CaptureMode::Window).await
}

/// 获取指定图片的原始宽高 (width, height)
#[tauri::command]
pub fn get_image_dimensions(path: String) -> Result<(u32, u32), String> {
    image::image_dimensions(&path).map_err(|e| format!("获取图片尺寸失败: {e}"))
}

/// 读取截图文件并返回 base64 数据 URL
///
/// @param path 文件路径
/// @returns `data:image/png;base64,...` 格式字符串
#[tauri::command]
pub fn read_image_as_base64(path: String) -> Result<String, String> {
    let bytes = fs::read(&path).map_err(|e| format!("读取文件失败: {e}"))?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(format!("data:image/png;base64,{b64}"))
}

/// 保存 base64 图片数据到文件
///
/// @param data 不含前缀或含 data URL 前缀的 base64 数据
/// @param path 目标文件路径
/// @returns 保存后的文件路径
#[tauri::command]
pub fn save_base64_image(data: String, path: String) -> Result<String, String> {
    let b64 = extract_base64_payload(&data);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| format!("Base64 解码失败: {e}"))?;

    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }

    fs::write(&path, &bytes).map_err(|e| format!("写入文件失败: {e}"))?;
    Ok(path)
}

/// 将 base64 图片数据写入剪贴板
///
/// @param data 不含前缀或含 data URL 前缀的 base64 数据
#[tauri::command]
pub fn copy_image_to_clipboard(data: String) -> Result<(), String> {
    let b64 = extract_base64_payload(&data);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| format!("Base64 解码失败: {e}"))?;

    let img = image::load_from_memory(&bytes).map_err(|e| format!("解析图片失败: {e}"))?;
    let rgba = img.to_rgba8();
    let (width, height) = rgba.dimensions();
    copy_rgba_to_clipboard(width, height, rgba.into_raw())
}

/// 获取截图历史记录（从 plugin_data 读取）
///
/// @param limit 最大条数，默认 50
/// @returns 按创建时间倒序排列的历史记录
#[tauri::command]
pub fn get_screenshot_history(limit: Option<usize>) -> Vec<ScreenshotRecord> {
    let max = limit.unwrap_or(50);
    let items = db_list_sync(
        None, // 内部系统调用
        PLUGIN_ID.to_string(),
        Some(HISTORY_PREFIX.to_string()),
    )
    .unwrap_or_default();

    let mut records: Vec<ScreenshotRecord> = items
        .into_iter()
        .filter_map(|item| serde_json::from_str(&item.value).ok())
        .collect();

    records.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    records.truncate(max);
    records
}

/// 删除截图历史记录
///
/// @param id 记录 ID
#[tauri::command]
pub fn delete_screenshot(id: String) -> Result<(), String> {
    let key = format!("{HISTORY_PREFIX}{id}");
    let items = db_list_sync(
        None, // 内部系统调用
        PLUGIN_ID.to_string(),
        Some(HISTORY_PREFIX.to_string()),
    )
    .unwrap_or_default();

    if let Some(item) = items.into_iter().find(|i| i.key == key) {
        if let Ok(record) = serde_json::from_str::<ScreenshotRecord>(&item.value) {
            if Path::new(&record.path).exists() {
                let _ = fs::remove_file(&record.path);
            }
        }
    }

    db_remove_sync(None, PLUGIN_ID.to_string(), key)
}

// 原生覆盖层回调通道：action 0=取消/关闭，1=进入编辑态，2=钉住（path 为导出图路径）
static OVERLAY_TX: Mutex<Option<std::sync::mpsc::Sender<(i32, String)>>> = Mutex::new(None);
fn set_overlay_tx(tx: std::sync::mpsc::Sender<(i32, String)>) {
    if let Ok(mut guard) = OVERLAY_TX.lock() {
        *guard = Some(tx);
    }
}

extern "C" fn native_overlay_callback(action: i32, path: *const std::ffi::c_char) {
    let path = if path.is_null() {
        String::new()
    } else {
        unsafe { std::ffi::CStr::from_ptr(path) }
            .to_string_lossy()
            .into_owned()
    };
    if let Ok(guard) = OVERLAY_TX.lock() {
        if let Some(tx) = guard.as_ref() {
            let _ = tx.send((action, path));
        }
    }
}

/// 区域/窗口截图 — Snipaste 式原生覆盖层：内存捕获 → 冻结框选 → 原位编辑标注。
///
/// 全部交互由 AppKit 原生窗口完成，不经过 WebView。用户在覆盖层内完成框选与
/// 标注后，可复制/保存/钉住/关闭；复制与保存由原生面板完成，钉住则回调导出
/// 图路径后复用原生钉图面板。
#[tauri::command]
pub async fn capture_area_native(
    app: tauri::AppHandle,
    mode: Option<String>,
    plugin_id: Option<String>,
) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    let mode = mode.unwrap_or_else(|| "area".to_string());
    if !matches!(mode.as_str(), "area" | "window") {
        return Err("Unsupported capture mode".into());
    }

    // 隐藏 launcher，等待一个合成帧，避免把主窗口截进冻结图
    if let Some(win) = app.get_webview_window("launcher") {
        let _ = win.hide();
    }
    tauri::async_runtime::spawn_blocking(|| std::thread::sleep(std::time::Duration::from_millis(150)))
        .await
        .map_err(|e| e.to_string())?;

    // 内存捕获光标所在显示器整屏
    let display_id = screenshot_capture::display_id_under_cursor();
    let image = tauri::async_runtime::spawn_blocking(move || {
        screenshot_capture::capture_display_image(display_id)
    })
    .await
    .map_err(|e| e.to_string())??;
    if image == 0 {
        return Err("屏幕捕获失败，请检查屏幕录制权限".into());
    }
    // 释放器：命令结束后回收内存图像
    struct ReleaseImage(usize);
    impl Drop for ReleaseImage {
        fn drop(&mut self) {
            screenshot_capture::release_image(self.0);
        }
    }
    let _release = ReleaseImage(image);

    // 获取窗口帧（供吸附与点击选窗）
    let frames = tauri::async_runtime::spawn_blocking(move || {
        screenshot_capture::window_frames_json(display_id)
    })
    .await
    .map_err(|e| e.to_string())?;
    let frames_json = serde_json::to_string(&frames).unwrap_or_else(|_| "[]".into());
    let (tx, rx) = std::sync::mpsc::channel::<(i32, String)>();
    set_overlay_tx(tx.clone());

    // 主线程显示原生覆盖层
    let mode_c = std::ffi::CString::new(mode.as_str()).map_err(|e| e.to_string())?;
    let frames_c = std::ffi::CString::new(frames_json).map_err(|e| e.to_string())?;
    let app_clone = app.clone();
    let mon = monitor_under_cursor(&app_clone).ok_or("找不到光标所在显示器")?;
    let (ox, oy) = (mon.position().x, mon.position().y);
    let sf = mon.scale_factor();
    let result = app
        .run_on_main_thread(move || {
            let raw = image as *mut std::ffi::c_void;
            let status = unsafe {
                fasty_overlay_show(
                    raw,
                    ox,
                    oy,
                    sf,
                    frames_c.as_ptr(),
                    mode_c.as_ptr(),
                    native_overlay_callback,
                )
            };
            if status != 0 {
                tx.send((0, String::new())).unwrap_or_default();
            }
        })
        .map_err(|e| e.to_string())?;
    let _ = result;

    // 等待覆盖层完成（取消/关闭 → action 0；钉住 → action 2）
    loop {
        let (action, path) = rx
            .recv_timeout(std::time::Duration::from_secs(300))
            .map_err(|e| format!("截图覆盖层超时或已退出: {e}"))?;
        if action == 0 {
            break;
        }
        if action == 2 && !path.is_empty() {
            // 复用原生钉图面板（独立于 WebView）
            let pin_path = path.clone();
            let app_for_pin = app.clone();
            let app_pin = app_for_pin.clone();
            let _ = app_for_pin.run_on_main_thread(move || {
                open_native_pin(&app_pin, &pin_path);
            });
        }
    }
    Ok(())
}

/// 用原生钉图面板展示导出的截图（无 WebView 参与）
fn open_native_pin(app: &tauri::AppHandle, path: &str) {
    use crate::commands::image_pin;
    use serde_json::json;
    let labels = json!({
        "title": "截图",
        "copy": "复制",
        "edit": "编辑",
        "ocr": "OCR",
        "close": "关闭",
        "busy": "识别中…",
        "empty": "未识别到文字",
        "error": "识别失败",
        "editError": "打开编辑器失败",
        "dismiss": "关闭",
    });
    let options = image_pin::PinOptions {
        path: path.to_string(),
        anchor: None,
        labels: serde_json::from_value(labels).unwrap_or_default(),
    };
    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let _ = crate::commands::image_pin::open_pin_for_native(&app_handle, options).await;
    });
}

/// 打开截图编辑器窗口（唯一权威路径，供 mainHide 与插件 UI 共用）
///
/// # 参数
/// - `app`: Tauri 应用句柄
/// - `path`: 截图文件路径
/// - `width`: 图片宽度（像素）
/// - `height`: 图片高度（像素）
#[tauri::command]
pub async fn open_screenshot_editor(
    app: tauri::AppHandle,
    path: String,
    width: Option<u32>,
    height: Option<u32>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || open_editor_window(&app, &path, width.unwrap_or(0), height.unwrap_or(0)))
        .await.map_err(|e| e.to_string())?
}

/// 定位光标所在的显示器（物理坐标判断，与 launcher 定位一致）
///
/// 注意：tauri 的 `monitor_from_point` 在 macOS 上接收的是逻辑点（CGDisplayBounds），
/// 而 `cursor_position` 返回物理像素，直接传入会因缩放系数导致命不中，
/// 编辑器窗口会错误地落在主屏。这里改用物理坐标遍历显示器矩形判断。
fn monitor_under_cursor(app: &tauri::AppHandle) -> Option<tauri::Monitor> {
    let monitors = app.available_monitors().ok()?;
    if monitors.is_empty() {
        return app.primary_monitor().ok().flatten();
    }
    let cursor = app.cursor_position().ok()?;
    for mon in monitors {
        let pos = mon.position();
        let size = mon.size();
        if point_in_monitor(
            cursor.x.round() as i32,
            cursor.y.round() as i32,
            pos.x,
            pos.y,
            size.width,
            size.height,
        ) {
            return Some(mon);
        }
    }
    app.primary_monitor().ok().flatten()
}

/// 内部：创建截图编辑器 WebviewWindow
pub fn open_editor_window(
    app: &tauri::AppHandle,
    path: &str,
    width: u32,
    height: u32,
) -> Result<String, String> {
    app.asset_protocol_scope().allow_file(path).map_err(|e| e.to_string())?;
    let label = format!(
        "screenshot-editor-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
    );
    let encoded = urlencoding::encode(path);
    let url = format!("/#/screenshot-editor?file={encoded}");

    let (mon_w, mon_h, sf, mon_x, mon_y) = if let Some(mon) = monitor_under_cursor(app) {
        let sf = mon.scale_factor();
        let size = mon.size().to_logical::<f64>(sf);
        (size.width, size.height, sf, mon.position().x, mon.position().y)
    } else {
        (1440.0, 900.0, 2.0, 0, 0)
    };

    let (img_w, img_h) = if width > 0 && height > 0 {
        (width, height)
    } else {
        get_image_dimensions(path.to_string()).unwrap_or((800, 600))
    };

    // 捕获结果尺寸始终是物理像素，按目标显示器的比例换算一次。
    let base_w = img_w as f64 / sf;
    let base_h = img_h as f64 / sf;
    let min_w = 820.0_f64.min(mon_w * 0.88);
    let min_h = 360.0_f64.min(mon_h * 0.88);
    let chrome_w = 24.0;
    let chrome_h = 88.0;
    let max_w = mon_w * 0.88;
    let max_h = mon_h * 0.88;
    let target_w = (base_w + chrome_w).clamp(min_w, max_w);
    let target_h = (base_h + chrome_h).clamp(min_h, max_h);

    match tauri::WebviewWindowBuilder::new(app, &label, tauri::WebviewUrl::App(url.into()))
        .title("Screenshot Editor")
        .inner_size(target_w, target_h)
        .min_inner_size(min_w, min_h)
        .decorations(false)
        .transparent(true)
        .resizable(true)
        .shadow(true)
        .visible(false)
        .focused(false)
        .always_on_top(true)
        .skip_taskbar(false)
        .build()
    {
        Ok(window) => {
            let position = tauri::PhysicalPosition::new(mon_x + ((mon_w - target_w) * sf / 2.0).round() as i32, mon_y + ((mon_h - target_h) * sf / 2.0).round() as i32);
            if let Err(error) = window.set_position(position).and_then(|_| window.set_size(tauri::LogicalSize::new(target_w, target_h))) {
                let _ = window.destroy(); return Err(error.to_string());
            }
            log::info!("截图编辑器已创建，等待首帧: {label} ({target_w}x{target_h})");
            Ok(label)
        }
        Err(e) => Err(format!("创建截图编辑器窗口失败: {e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capture_result_serializes_roundtrip() {
        let res = CaptureResult {
            path: "/tmp/x.png".into(),
            width: 100,
            height: 200,
        };
        let json = serde_json::to_string(&res).unwrap();
        let back: CaptureResult = serde_json::from_str(&json).unwrap();
        assert_eq!(back.width, 100);
        assert_eq!(back.height, 200);
    }
}
