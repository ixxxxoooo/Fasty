// @author ixxxxoooo
//! 原生钉图入口：后台解码、主线程 AppKit 面板、OCR 和编辑器安全交接。
use super::image_assets;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    ffi::{c_char, c_void, CStr, CString},
    path::PathBuf,
    sync::{Mutex, OnceLock},
};
use tauri::{Listener, Manager};

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct PinAnchor {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}
#[derive(Clone, Deserialize, Serialize)]
pub struct PinOptions {
    path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    anchor: Option<PinAnchor>,
    labels: HashMap<String, String>,
}
#[derive(Clone)]
struct PinState {
    path: PathBuf,
    source: String,
    plugin_id: Option<String>,
}
static PINS: OnceLock<Mutex<HashMap<String, PinState>>> = OnceLock::new();
static APP: OnceLock<tauri::AppHandle> = OnceLock::new();
fn pins() -> &'static Mutex<HashMap<String, PinState>> {
    PINS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn validate(options: &PinOptions) -> AppResult<()> {
    if options.path.is_empty()
        || options.path.len() > 4096
        || !std::path::Path::new(&options.path).is_absolute()
    {
        return Err("Pin requires an absolute image path".into());
    }
    if let Some(a) = &options.anchor {
        if [a.x, a.y, a.width, a.height]
            .iter()
            .any(|n| !n.is_finite() || n.abs() > 100_000.0)
            || a.width < 1.0
            || a.height < 1.0
        {
            return Err("Invalid pin bounds".into());
        }
    }
    for key in [
        "title",
        "copy",
        "edit",
        "ocr",
        "close",
        "busy",
        "empty",
        "error",
        "editError",
        "dismiss",
    ] {
        if !options
            .labels
            .get(key)
            .is_some_and(|v| !v.is_empty() && v.len() <= 2048)
        {
            return Err("Missing pin localization".into());
        }
    }
    Ok(())
}
fn remove_pin(id: &str) {
    if let Some(state) = pins().lock().unwrap_or_else(|e| e.into_inner()).remove(id) {
        let _ = std::fs::remove_file(state.path);
    }
}

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_pin_load(path: *const c_char) -> *mut c_void;
    fn fasty_pin_release(image: *mut c_void);
    fn fasty_pin_show(
        json: *const c_char,
        image: *mut c_void,
        source: *mut c_void,
        callback: extern "C" fn(*const c_char, *const c_char),
    ) -> i32;
    fn fasty_pin_close(id: *const c_char);
    fn fasty_pin_update(id: *const c_char, json: *const c_char);
}
struct DecodedImage(usize);
impl Drop for DecodedImage {
    fn drop(&mut self) {
        #[cfg(target_os = "macos")]
        unsafe {
            fasty_pin_release(self.0 as *mut c_void);
        }
    }
}

fn default_pin_labels() -> HashMap<String, String> {
    let zh = crate::services::settings_service::get_setting("language")
        .as_deref()
        .map(|v| v.starts_with("zh"))
        .unwrap_or(true);
    if zh {
        HashMap::from([
            ("title".into(), "钉图".into()),
            ("copy".into(), "复制".into()),
            ("edit".into(), "重新编辑".into()),
            ("ocr".into(), "OCR 识别".into()),
            ("close".into(), "关闭 (ESC)".into()),
            ("dismiss".into(), "关闭".into()),
            ("busy".into(), "正在识别…".into()),
            ("empty".into(), "未识别到文字".into()),
            ("error".into(), "操作失败".into()),
            ("editError".into(), "无法打开图片编辑器，请重试。".into()),
        ])
    } else {
        HashMap::from([
            ("title".into(), "Pinned Image".into()),
            ("copy".into(), "Copy".into()),
            ("edit".into(), "Re-edit".into()),
            ("ocr".into(), "OCR".into()),
            ("close".into(), "Close (Esc)".into()),
            ("dismiss".into(), "Close".into()),
            ("busy".into(), "Recognizing…".into()),
            ("empty".into(), "No text found".into()),
            ("error".into(), "Operation failed".into()),
            (
                "editError".into(),
                "Could not open the image editor. Please try again.".into(),
            ),
        ])
    }
}

/// 无 Webview 源窗口时钉住（快捷键 / Quick Access 浮层）。
pub async fn open_image_pin_standalone(app: tauri::AppHandle, path: String) -> AppResult<String> {
    let options = PinOptions {
        path,
        anchor: None,
        labels: default_pin_labels(),
    };
    validate(&options)?;
    let _ = APP.set(app.clone());
    let id = format!("native-pin-{}", uuid::Uuid::new_v4());
    {
        let mut states = pins().lock().unwrap_or_else(|e| e.into_inner());
        if states.len() >= 32 {
            return Err("Too many image pins".into());
        }
        states.insert(
            id.clone(),
            PinState {
                path: PathBuf::new(),
                source: "screenshot-overlay".into(),
                plugin_id: Some("screenshot".into()),
            },
        );
    }
    let result = open_pin_inner(&app, None, &id, options).await;
    if result.is_err() {
        remove_pin(&id);
    }
    result.map(|()| id)
}

#[tauri::command]
pub async fn open_image_pin(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    options: PinOptions,
    plugin_id: Option<String>,
) -> AppResult<String> {
    crate::services::permission_guard::require_permission(plugin_id.as_deref(), "fs.read")?;
    validate(&options)?;
    if options.anchor.is_some() && !window.label().starts_with("screenshot-editor-") {
        return Err("Only the screenshot editor can anchor a pin to its canvas".into());
    }
    let _ = APP.set(app.clone());
    let id = format!("native-pin-{}", uuid::Uuid::new_v4());
    {
        let mut states = pins().lock().unwrap_or_else(|e| e.into_inner());
        if states.len() >= 32 {
            return Err("Too many image pins".into());
        }
        states.insert(
            id.clone(),
            PinState {
                path: PathBuf::new(),
                source: window.label().into(),
                plugin_id,
            },
        );
    }
    let result = open_pin_inner(&app, Some(window), &id, options).await;
    if result.is_err() {
        remove_pin(&id);
    }
    result.map(|()| id)
}

async fn open_pin_inner(
    app: &tauri::AppHandle,
    window: Option<tauri::WebviewWindow>,
    id: &str,
    options: PinOptions,
) -> AppResult<()> {
    let path = options.path.clone();
    let (snapshot, decoded) = tauri::async_runtime::spawn_blocking(move || {
        let snapshot = image_assets::snapshot_image(std::path::Path::new(&path))?;
        let cpath =
            CString::new(snapshot.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
        #[cfg(target_os = "macos")]
        let raw = unsafe { fasty_pin_load(cpath.as_ptr()) };
        #[cfg(not(target_os = "macos"))]
        let raw: *mut c_void = std::ptr::null_mut();
        if raw.is_null() {
            let _ = std::fs::remove_file(snapshot);
            return Err("Native image decoding failed".to_string());
        }
        Ok((snapshot, DecodedImage(raw as usize)))
    })
    .await
    .map_err(|e| e.to_string())??;
    if let Some(state) = pins().lock().unwrap_or_else(|e| e.into_inner()).get_mut(id) {
        state.path = snapshot;
    }
    let mut data = serde_json::to_value(options).map_err(|e| e.to_string())?;
    data["id"] = id.into();
    let json = CString::new(data.to_string()).map_err(|e| e.to_string())?;
    let id = id.to_string();
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        #[cfg(target_os = "macos")]
        let result: AppResult<()> = {
            let raw = decoded.0 as *mut c_void;
            std::mem::forget(decoded);
            let source = window
                .as_ref()
                .and_then(|w| w.ns_window().ok())
                .map(|p| p as *mut c_void)
                .unwrap_or(std::ptr::null_mut());
            let status = unsafe { fasty_pin_show(json.as_ptr(), raw, source, native_action) };
            if status == 0 {
                Ok(())
            } else {
                Err("Native pin creation failed".into())
            }
        };
        #[cfg(not(target_os = "macos"))]
        let result: AppResult<()> = {
            let _ = window;
            Err("Native pins require macOS".into())
        };
        // 调用方已经退出时，晚创建的窗口也必须释放。
        if tx.send(result).is_err() {
            close_native(&id);
        }
    })
    .map_err(|e| e.to_string())?;
    tokio::time::timeout(std::time::Duration::from_secs(15), rx)
        .await
        .map_err(|_| "Native pin creation timed out".to_string())?
        .map_err(|e| e.to_string())??;
    log::info!("Native image pin displayed");
    Ok(())
}

fn close_native(id: &str) {
    #[cfg(target_os = "macos")]
    if let Ok(id) = CString::new(id) {
        unsafe {
            fasty_pin_close(id.as_ptr());
        }
    }
}
#[tauri::command]
pub async fn close_image_pin(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    id: String,
    plugin_id: Option<String>,
) -> AppResult<()> {
    let state = pins()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(&id)
        .cloned();
    if let Some(state) = state {
        if state.source != window.label() || state.plugin_id != plugin_id {
            return Err("Pin belongs to another caller".into());
        }
        app.run_on_main_thread(move || close_native(&id))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn update_native(app: &tauri::AppHandle, id: String, value: serde_json::Value) {
    let _ = app.run_on_main_thread(move || {
        #[cfg(target_os = "macos")]
        if let (Ok(id), Ok(json)) = (CString::new(id), CString::new(value.to_string())) {
            unsafe {
                fasty_pin_update(id.as_ptr(), json.as_ptr());
            }
        }
    });
}
extern "C" fn native_action(id: *const c_char, action: *const c_char) {
    // FFI 边界不允许 panic 穿过 Objective-C 栈。
    let result = std::panic::catch_unwind(|| {
        let id = unsafe { CStr::from_ptr(id) }.to_string_lossy().into_owned();
        let action = unsafe { CStr::from_ptr(action) }
            .to_string_lossy()
            .into_owned();
        if action == "closed" {
            remove_pin(&id);
            return;
        }
        let Some(app) = APP.get().cloned() else {
            return;
        };
        let Some(state) = pins()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&id)
            .cloned()
        else {
            return;
        };
        tauri::async_runtime::spawn(async move {
            if action == "ocr" {
                let result = crate::services::ocr_service::recognize(
                    state.path.to_string_lossy().into_owned(),
                    None,
                )
                .await;
                let value = match result {
                    Ok(result) => serde_json::to_value(result).unwrap_or_default(),
                    Err(error) => {
                        log::warn!("Native pin OCR failed: {error}");
                        serde_json::json!({"error": true})
                    }
                };
                update_native(&app, id, value);
            } else if action == "edit" {
                if let Err(error) = edit_pin(&app, &id, &state.path).await {
                    log::warn!("Native pin editing failed: {error}");
                    update_native(&app, id, serde_json::json!({"editError": true}));
                }
            }
        });
    });
    if result.is_err() {
        log::error!("Native pin callback panicked");
    }
}

async fn edit_pin(app: &tauri::AppHandle, id: &str, path: &std::path::Path) -> AppResult<()> {
    let source = path.to_path_buf();
    let snapshot =
        tauri::async_runtime::spawn_blocking(move || image_assets::snapshot_image(&source))
            .await
            .map_err(|e| e.to_string())??;
    // 在关闭钉图前读取画面 frame，供编辑窗原位叠放。
    let content_anchor = pin_content_anchor(app, id).await;
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
    let listener = app.listen("fasty:window-presented", move |event| {
        if let Ok(value) = serde_json::from_str::<serde_json::Value>(event.payload()) {
            let _ = tx.send(value);
        }
    });
    if !pins()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .contains_key(id)
    {
        app.unlisten(listener);
        let _ = std::fs::remove_file(snapshot);
        return Err("Pin was closed".into());
    }
    let target_app = app.clone();
    let target_path = snapshot.clone();
    let target = tauri::async_runtime::spawn_blocking(move || {
        super::screenshot::open_editor_window(
            &target_app,
            &target_path.to_string_lossy(),
            0,
            0,
            content_anchor,
        )
    })
    .await
    .map_err(|e| AppError::from(e.to_string()));
    let result = match target {
        Ok(Ok(label)) => {
            if !pins()
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .contains_key(id)
            {
                app.unlisten(listener);
                if let Some(window) = app.get_webview_window(&label) {
                    let _ = window.destroy();
                }
                let _ = std::fs::remove_file(snapshot);
                return Err("Pin was closed".into());
            }
            let ready = tokio::time::timeout(std::time::Duration::from_secs(15), async {
                while let Some(value) = rx.recv().await {
                    if value["label"].as_str() == Some(&label) {
                        return if value.get("error").is_none() {
                            Ok(())
                        } else {
                            Err(AppError::from("Editor failed to load image"))
                        };
                    }
                }
                Err("Editor readiness unavailable".into())
            })
            .await
            .unwrap_or_else(|_| Err("Editor readiness timed out".into()));
            if ready.is_err() {
                if let Some(window) = app.get_webview_window(&label) {
                    let _ = window.destroy();
                }
            }
            ready
        }
        Ok(Err(error)) | Err(error) => Err(error),
    };
    app.unlisten(listener);
    if result.is_ok() {
        let id = id.to_owned();
        app.run_on_main_thread(move || close_native(&id))
            .map_err(|e| e.to_string())?;
    } else {
        let _ = std::fs::remove_file(snapshot);
    }
    result
}

/// 在主线程读取钉图图片区域的 Cocoa 屏幕 frame。
async fn pin_content_anchor(
    app: &tauri::AppHandle,
    id: &str,
) -> Option<crate::services::editor_geometry::ContentAnchor> {
    #[cfg(target_os = "macos")]
    {
        let id = id.to_string();
        let (tx, rx) = tokio::sync::oneshot::channel();
        let _ = app.run_on_main_thread(move || {
            let mut x = 0.0;
            let mut y = 0.0;
            let mut w = 0.0;
            let mut h = 0.0;
            let ok = unsafe {
                let c_id = std::ffi::CString::new(id).ok();
                match c_id {
                    Some(c_id) => {
                        fasty_pin_content_frame(c_id.as_ptr(), &mut x, &mut y, &mut w, &mut h) == 1
                    }
                    None => false,
                }
            };
            let _ = tx.send(if ok {
                Some(crate::services::editor_geometry::ContentAnchor {
                    x,
                    y,
                    width: w,
                    height: h,
                })
            } else {
                None
            });
        });
        return rx.await.ok().flatten();
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, id);
        None
    }
}

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_pin_content_frame(
        id: *const std::ffi::c_char,
        x: *mut f64,
        y: *mut f64,
        w: *mut f64,
        h: *mut f64,
    ) -> i32;
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_native_pin_geometry() {
        let mut options = PinOptions {
            path: "/tmp/image.png".into(),
            anchor: Some(PinAnchor {
                x: 0.0,
                y: 0.0,
                width: -1.0,
                height: 100.0,
            }),
            labels: HashMap::new(),
        };
        assert!(validate(&options).is_err());
        options.anchor.as_mut().unwrap().width = f64::NAN;
        assert!(validate(&options).is_err());
    }
}
