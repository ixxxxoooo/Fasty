// @author ixxxxoooo
//! 截图浮窗卡片：捕获后左下角缩略图，默认 30s 自动收起；
//! 点卡片 / 空格回到原地编辑（卡片不消失），只有关闭按钮与计时到点会收掉它。

use serde_json::json;
use std::{
    collections::HashMap,
    ffi::{c_char, c_void, CStr, CString},
    path::PathBuf,
    sync::{Mutex, OnceLock},
};

#[derive(Clone)]
struct OverlayState {
    path: PathBuf,
    width: u32,
    height: u32,
    session_id: Option<String>,
}

static OVERLAYS: OnceLock<Mutex<HashMap<String, OverlayState>>> = OnceLock::new();
static APP: OnceLock<tauri::AppHandle> = OnceLock::new();

fn overlays() -> &'static Mutex<HashMap<String, OverlayState>> {
    OVERLAYS.get_or_init(|| Mutex::new(HashMap::new()))
}

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_overlay_load(path: *const c_char) -> *mut c_void;
    fn fasty_overlay_release(image: *mut c_void);
    fn fasty_overlay_show(
        json: *const c_char,
        image: *mut c_void,
        callback: extern "C" fn(*const c_char, *const c_char),
    ) -> i32;
    fn fasty_overlay_close(id: *const c_char);
    fn fasty_overlay_close_all();
}

struct DecodedImage(usize);
impl Drop for DecodedImage {
    fn drop(&mut self) {
        #[cfg(target_os = "macos")]
        unsafe {
            fasty_overlay_release(self.0 as *mut c_void);
        }
    }
}

fn overlay_labels() -> HashMap<&'static str, String> {
    let zh = crate::services::settings_service::get_setting("language")
        .as_deref()
        .map(|v| v.starts_with("zh"))
        .unwrap_or(true);
    if zh {
        HashMap::from([
            ("copied", "已复制".into()),
            ("annotate", "编辑".into()),
            ("pin", "钉住".into()),
            ("close", "关闭".into()),
        ])
    } else {
        HashMap::from([
            ("copied", "Copied".into()),
            ("annotate", "Edit".into()),
            ("pin", "Pin".into()),
            ("close", "Close".into()),
        ])
    }
}

/// 释放卡片对应的截图会话（卡片收掉后再也回不去原地编辑，静帧可以丢了）。
fn release_session(state: &OverlayState) {
    if let Some(session_id) = state.session_id.as_deref() {
        crate::services::screenshot_capture::session_release(session_id);
    }
}

/// 退出清场：静默关掉全部浮层并释放所有静帧会话（主线程，同步）。
pub fn shutdown_overlays(app: &tauri::AppHandle) {
    let removed: Vec<OverlayState> = {
        let mut states = overlays().lock().unwrap_or_else(|e| e.into_inner());
        let all = states.values().cloned().collect();
        states.clear();
        all
    };
    for state in removed {
        release_session(&state);
    }
    crate::services::screenshot_capture::release_all_sessions();
    #[cfg(target_os = "macos")]
    {
        let app = app.clone();
        let _ = app.run_on_main_thread(|| unsafe {
            fasty_overlay_close_all();
        });
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
    }
}

/// 卡片 id：优先复用截图会话 id。
///
/// 原生侧「原地编辑确认后刷新卡片预览」是按会话 id 找卡片的，两边必须是同一个字符串。
fn overlay_id_for(session_id: Option<&str>) -> String {
    match session_id.filter(|id| !id.is_empty()) {
        Some(session_id) => session_id.to_string(),
        None => format!("screenshot-overlay-{}", uuid::Uuid::new_v4()),
    }
}

/// 展示截图浮窗卡片（主线程 AppKit）。多张并存竖向队列，各自计时，最新一张在最上面。
///
/// `session_id`：截图会话标识。点卡片会用它回到原地编辑，卡片关闭则释放会话。
pub async fn show_screenshot_overlay(
    app: &tauri::AppHandle,
    path: &str,
    width: u32,
    height: u32,
    origin_x: Option<f64>,
    origin_y: Option<f64>,
    origin_w: Option<f64>,
    origin_h: Option<f64>,
    session_id: Option<&str>,
) -> Result<(), String> {
    let _ = APP.set(app.clone());

    let id = overlay_id_for(session_id);
    {
        let mut states = overlays().lock().unwrap_or_else(|e| e.into_inner());
        states.insert(
            id.clone(),
            OverlayState {
                path: PathBuf::from(path),
                width,
                height,
                session_id: session_id.map(str::to_string),
            },
        );
    }

    let path_owned = path.to_string();
    let decoded = tauri::async_runtime::spawn_blocking(move || {
        let cpath = CString::new(path_owned).map_err(|e| e.to_string())?;
        #[cfg(target_os = "macos")]
        let raw = unsafe { fasty_overlay_load(cpath.as_ptr()) };
        #[cfg(not(target_os = "macos"))]
        let raw: *mut c_void = std::ptr::null_mut();
        if raw.is_null() {
            return Err("Overlay image decoding failed".to_string());
        }
        Ok(DecodedImage(raw as usize))
    })
    .await
    .map_err(|e| e.to_string())??;

    let mut payload = json!({
        "id": id,
        "path": path,
        "labels": overlay_labels(),
    });
    // 截图选区（Cocoa）：飞入动画起点
    if let (Some(x), Some(y), Some(w), Some(h)) = (origin_x, origin_y, origin_w, origin_h) {
        payload["fromX"] = json!(x);
        payload["fromY"] = json!(y);
        payload["fromW"] = json!(w);
        payload["fromH"] = json!(h);
    }
    log::info!("[FastyOverlay] show 准备 id={id} session={session_id:?}");
    let json = CString::new(payload.to_string()).map_err(|e| e.to_string())?;
    let id_for_thread = id.clone();
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        #[cfg(target_os = "macos")]
        let result: Result<(), String> = {
            let raw = decoded.0 as *mut c_void;
            std::mem::forget(decoded);
            let status = unsafe { fasty_overlay_show(json.as_ptr(), raw, overlay_action) };
            if status == 0 {
                Ok(())
            } else {
                Err("Native overlay creation failed".into())
            }
        };
        #[cfg(not(target_os = "macos"))]
        let result: Result<(), String> = {
            let _ = (decoded, json);
            Err("Screenshot overlay requires macOS".into())
        };
        if tx.send(result).is_err() {
            close_native(&id_for_thread);
        }
    })
    .map_err(|e| e.to_string())?;

    tokio::time::timeout(std::time::Duration::from_secs(10), rx)
        .await
        .map_err(|_| "Overlay creation timed out".to_string())?
        .map_err(|e| e.to_string())??;

    log::info!("[FastyOverlay] show 成功 id={id} path={path} size={width}x{height}");
    Ok(())
}

fn close_native(id: &str) {
    #[cfg(target_os = "macos")]
    if let Ok(id) = CString::new(id) {
        unsafe {
            fasty_overlay_close(id.as_ptr());
        }
    }
}

fn take_overlay(id: &str) -> Option<OverlayState> {
    overlays()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(id)
}

fn peek_overlay(id: &str) -> Option<OverlayState> {
    overlays()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(id)
        .cloned()
}

extern "C" fn overlay_action(id: *const c_char, action: *const c_char) {
    let result = std::panic::catch_unwind(|| {
        let id = unsafe { CStr::from_ptr(id) }.to_string_lossy().into_owned();
        let action = unsafe { CStr::from_ptr(action) }
            .to_string_lossy()
            .into_owned();
        log::info!("[FastyOverlay] callback action={action} id={id}");
        let Some(app) = APP.get().cloned() else {
            log::warn!("[FastyOverlay] callback 无 AppHandle，丢弃 action={action} id={id}");
            return;
        };

        // 点卡片 / 空格：回到原地编辑。卡片保持不动，会话继续留着。
        if action == "annotate" {
            let Some(state) = peek_overlay(&id) else {
                log::warn!("[FastyOverlay] annotate 找不到状态 id={id}");
                return;
            };
            log::info!(
                "[FastyOverlay] annotate 回到原地编辑 id={id} size={}x{}",
                state.width,
                state.height
            );
            let Some(session_id) = state.session_id else {
                log::warn!("[FastyOverlay] annotate 无会话，无法回原地编辑 id={id}");
                return;
            };
            tauri::async_runtime::spawn(async move {
                if let Err(error) = crate::services::screenshot_capture::session_edit(&session_id) {
                    log::warn!("[FastyOverlay] 回到原地编辑失败 id={id}: {error}");
                }
            });
            return;
        }

        // 原地编辑取消：恢复卡片的计时 / 键盘 / 点击，清掉编辑标记。
        if action == "resume" {
            crate::services::screenshot_capture::clear_session_editing(&id);
            if peek_overlay(&id).is_none() {
                crate::services::screenshot_capture::clear_action_sink(&id);
            }
            return;
        }

        // 原地编辑确认：文件已覆盖，刷新剪贴板与历史缩略图；卡片保持不动。
        if action == "updated" {
            crate::services::screenshot_capture::clear_session_editing(&id);
            if peek_overlay(&id).is_none() {
                crate::services::screenshot_capture::clear_action_sink(&id);
            }
            let Some(path) = peek_overlay(&id).map(|state| state.path.to_string_lossy().into_owned())
            else {
                return;
            };
            let app_for_task = app.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(error) =
                    crate::commands::screenshot::copy_capture_file_to_clipboard(&path)
                {
                    log::warn!("[FastyOverlay] 编辑后复制剪贴板失败: {error}");
                }
                crate::commands::screenshot::refresh_history_for_path(&app_for_task, &path);
            });
            return;
        }

        let state = take_overlay(&id);
        match action.as_str() {
            "pin" => {
                let Some(state) = state else {
                    log::warn!("[FastyOverlay] pin 找不到状态 id={id}");
                    return;
                };
                let path = state.path.to_string_lossy().into_owned();
                log::info!("[FastyOverlay] pin id={id} path={path}");
                let _ = app.run_on_main_thread({
                    let id = id.clone();
                    move || close_native(&id)
                });
                tauri::async_runtime::spawn(async move {
                    if let Err(error) =
                        crate::commands::image_pin::open_image_pin_standalone(app, path).await
                    {
                        log::warn!("[FastyOverlay] pin 失败 id={id}: {error}");
                    }
                });
                release_session(&state);
            }
            "close" | "closed" => {
                if let Some(state) = state {
                    release_session(&state);
                }
                if action == "close" {
                    let _ = app.run_on_main_thread(move || close_native(&id));
                }
            }
            _ => {
                if let Some(state) = state {
                    release_session(&state);
                }
                log::debug!("[FastyOverlay] 未知 action={action} id={id}");
            }
        }
    });
    if result.is_err() {
        log::error!("[FastyOverlay] callback panicked");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state(session: Option<&str>) -> OverlayState {
        OverlayState {
            path: PathBuf::from("/tmp/a.png"),
            width: 10,
            height: 20,
            session_id: session.map(str::to_string),
        }
    }

    #[test]
    fn overlay_state_roundtrip() {
        {
            let mut states = overlays().lock().unwrap_or_else(|e| e.into_inner());
            states.insert("unit-test-overlay".into(), state(Some("sess-1")));
        }
        let taken = take_overlay("unit-test-overlay").expect("state");
        assert_eq!(taken.width, 10);
        assert_eq!(taken.session_id.as_deref(), Some("sess-1"));
        assert!(take_overlay("unit-test-overlay").is_none());
    }

    #[test]
    fn peek_keeps_state_for_annotate() {
        {
            let mut states = overlays().lock().unwrap_or_else(|e| e.into_inner());
            states.insert("unit-test-peek".into(), state(Some("sess-2")));
        }
        assert_eq!(
            peek_overlay("unit-test-peek").and_then(|s| s.session_id).as_deref(),
            Some("sess-2")
        );
        // 点卡片回编辑时状态必须还在，否则第二次点击就失效了
        assert!(peek_overlay("unit-test-peek").is_some());
        take_overlay("unit-test-peek");
    }

    #[test]
    fn overlay_id_reuses_session_id() {
        // 卡片 id 必须与会话 id 一致，否则原地编辑确认后原生刷不到卡片预览
        assert_eq!(overlay_id_for(Some("screenshot-session-1")), "screenshot-session-1");
        assert!(overlay_id_for(None).starts_with("screenshot-overlay-"));
        assert!(overlay_id_for(Some("")).starts_with("screenshot-overlay-"));
    }

    #[test]
    fn release_session_tolerates_missing_id() {
        release_session(&state(None));
        assert!(peek_overlay("missing").is_none());
    }
}
