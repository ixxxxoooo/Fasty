// @author ixxxxoooo
//! 截图 Quick Access 浮层：捕获后左下角缩略图，空格/点击进入编辑器。

use serde_json::json;
use std::{
    collections::HashMap,
    ffi::{c_char, c_void, CStr, CString},
    path::PathBuf,
    sync::{Mutex, OnceLock},
};
use tauri::{AppHandle, WebviewWindow};

#[derive(Clone)]
struct OverlayState {
    path: PathBuf,
    width: u32,
    height: u32,
    origin_x: Option<f64>,
    origin_y: Option<f64>,
    origin_w: Option<f64>,
    origin_h: Option<f64>,
}

static OVERLAYS: OnceLock<Mutex<HashMap<String, OverlayState>>> = OnceLock::new();
static PENDING_COLLAPSE: OnceLock<Mutex<Option<OverlayState>>> = OnceLock::new();
static APP: OnceLock<tauri::AppHandle> = OnceLock::new();

fn overlays() -> &'static Mutex<HashMap<String, OverlayState>> {
    OVERLAYS.get_or_init(|| Mutex::new(HashMap::new()))
}

fn pending_collapse() -> &'static Mutex<Option<OverlayState>> {
    PENDING_COLLAPSE.get_or_init(|| Mutex::new(None))
}

fn set_pending_collapse(state: OverlayState) {
    *pending_collapse()
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = Some(state);
}

fn take_pending_collapse() -> Option<OverlayState> {
    pending_collapse()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
}

fn clear_pending_collapse() {
    let _ = take_pending_collapse();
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
    #[allow(dead_code)]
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
            ("edit", "编辑".into()),
            ("pin", "钉住".into()),
            ("close", "关闭".into()),
        ])
    } else {
        HashMap::from([
            ("copied", "Copied".into()),
            ("edit", "Edit".into()),
            ("pin", "Pin".into()),
            ("close", "Close".into()),
        ])
    }
}

/// 主线程静默关闭全部浮层（调试/清场用）
#[allow(dead_code)]
pub async fn dismiss_all_overlays(app: &tauri::AppHandle) -> Result<(), String> {
    clear_pending_collapse();
    {
        overlays()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clear();
    }
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        #[cfg(target_os = "macos")]
        unsafe {
            fasty_overlay_close_all();
        }
        let _ = tx.send(());
    })
    .map_err(|e| e.to_string())?;
    tokio::time::timeout(std::time::Duration::from_secs(3), rx)
        .await
        .map_err(|_| "Dismiss overlays timed out".to_string())?
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// 展示截图 Quick Access 浮层（主线程 AppKit）。
/// CleanShot 逻辑：多张并存竖向队列，不替换上一次。
///
/// `fly_from_edit`：从编辑器缩回时，飞入起点用「编辑器目标矩形」（居中/原位），
/// 而不是截图选区。
pub async fn show_screenshot_overlay(
    app: &tauri::AppHandle,
    path: &str,
    width: u32,
    height: u32,
    origin_x: Option<f64>,
    origin_y: Option<f64>,
    origin_w: Option<f64>,
    origin_h: Option<f64>,
    fly_from_edit: bool,
) -> Result<(), String> {
    let _ = APP.set(app.clone());
    clear_pending_collapse();

    let id = format!("screenshot-overlay-{}", uuid::Uuid::new_v4());
    {
        let mut states = overlays().lock().unwrap_or_else(|e| e.into_inner());
        states.insert(
            id.clone(),
            OverlayState {
                path: PathBuf::from(path),
                width,
                height,
                origin_x,
                origin_y,
                origin_w,
                origin_h,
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

    let placement = super::screenshot::editor_placement_for_overlay();
    let mut payload = json!({
        "id": id,
        "labels": overlay_labels(),
        "placement": placement,
        "flyFromEdit": fly_from_edit,
    });
    // 截图选区（Cocoa）；原位模式与飞出终点计算用
    if let (Some(x), Some(y), Some(w), Some(h)) = (origin_x, origin_y, origin_w, origin_h) {
        payload["fromX"] = json!(x);
        payload["fromY"] = json!(y);
        payload["fromW"] = json!(w);
        payload["fromH"] = json!(h);
    }
    log::info!(
        "[FastyOverlay] show 准备 id={id} placement={placement} flyFromEdit={fly_from_edit}"
    );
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

fn resolve_anchor(state: &OverlayState) -> Option<crate::services::editor_geometry::ContentAnchor> {
    let candidate = match (
        state.origin_x,
        state.origin_y,
        state.origin_w,
        state.origin_h,
    ) {
        (Some(x), Some(y), Some(w), Some(h)) if w >= 1.0 && h >= 1.0 => {
            Some(crate::services::editor_geometry::ContentAnchor {
                x,
                y,
                width: w,
                height: h,
            })
        }
        _ => None,
    };
    super::screenshot::resolve_editor_anchor(candidate)
}

/// 无操作时按空格：关闭编辑器并恢复 Quick Access 浮层
#[tauri::command]
pub async fn collapse_screenshot_editor_to_overlay(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<(), String> {
    let Some(state) = take_pending_collapse() else {
        return Err("No collapsible screenshot session".into());
    };
    let path = state.path.to_string_lossy().into_owned();
    let width = state.width;
    let height = state.height;
    let origin_x = state.origin_x;
    let origin_y = state.origin_y;
    let origin_w = state.origin_w;
    let origin_h = state.origin_h;

    if let Err(e) = window.close() {
        log::warn!("Collapse: close editor failed: {e}");
    }

    show_screenshot_overlay(
        &app, &path, width, height, origin_x, origin_y, origin_w, origin_h, true,
    )
    .await
}

/// 用户已操作编辑器，或 Esc 关闭：放弃缩回会话
#[tauri::command]
pub fn clear_screenshot_overlay_collapse() -> Result<(), String> {
    clear_pending_collapse();
    Ok(())
}

extern "C" fn overlay_action(id: *const c_char, action: *const c_char) {
    let result = std::panic::catch_unwind(|| {
        let id = unsafe { CStr::from_ptr(id) }.to_string_lossy().into_owned();
        let action = unsafe { CStr::from_ptr(action) }
            .to_string_lossy()
            .into_owned();
        log::info!("[FastyOverlay] callback action={action} id={id}");
        if action == "closed" {
            let removed = take_overlay(&id).is_some();
            log::info!("[FastyOverlay] closed 清理状态 id={id} hadState={removed}");
            return;
        }
        let Some(app) = APP.get().cloned() else {
            log::warn!("[FastyOverlay] callback 无 AppHandle，丢弃 action={action} id={id}");
            return;
        };
        tauri::async_runtime::spawn(async move {
            match action.as_str() {
                "edit" => {
                    let Some(state) = take_overlay(&id) else {
                        log::warn!("[FastyOverlay] edit 找不到状态 id={id}（可能已关闭）");
                        return;
                    };
                    // 保留会话，便于无操作时空格缩回浮层
                    set_pending_collapse(state.clone());
                    let path = state.path.to_string_lossy().into_owned();
                    let anchor = resolve_anchor(&state);
                    log::info!(
                        "[FastyOverlay] edit 开编辑器 id={id} path={} size={}x{} anchor={}",
                        path,
                        state.width,
                        state.height,
                        anchor.is_some()
                    );
                    // 原生侧自行飞出后关闭；这里立刻开编辑器与动画并行
                    if let Err(e) = super::screenshot::open_editor_window_ex(
                        &app,
                        &path,
                        state.width,
                        state.height,
                        anchor,
                        true,
                    ) {
                        clear_pending_collapse();
                        log::warn!("[FastyOverlay] edit 失败 id={id}: {e}");
                        let _ = app.run_on_main_thread({
                            let id = id.clone();
                            move || close_native(&id)
                        });
                    } else {
                        log::info!("[FastyOverlay] edit 成功 id={id}");
                    }
                }
                "pin" => {
                    clear_pending_collapse();
                    let Some(state) = take_overlay(&id) else {
                        log::warn!("[FastyOverlay] pin 找不到状态 id={id}");
                        return;
                    };
                    let path = state.path.to_string_lossy().into_owned();
                    log::info!("[FastyOverlay] pin id={id} path={path}");
                    let _ = app.run_on_main_thread({
                        let id = id.clone();
                        move || close_native(&id)
                    });
                    if let Err(e) =
                        super::image_pin::open_image_pin_standalone(app.clone(), path).await
                    {
                        log::warn!("[FastyOverlay] pin 失败 id={id}: {e}");
                    }
                }
                "close" => {
                    clear_pending_collapse();
                    let removed = take_overlay(&id).is_some();
                    log::info!("[FastyOverlay] close id={id} hadState={removed}");
                    let _ = app.run_on_main_thread(move || close_native(&id));
                }
                _ => log::debug!("[FastyOverlay] 未知 action={action} id={id}"),
            }
        });
    });
    if result.is_err() {
        log::error!("[FastyOverlay] callback panicked");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pending_collapse_roundtrip() {
        clear_pending_collapse();
        set_pending_collapse(OverlayState {
            path: PathBuf::from("/tmp/a.png"),
            width: 10,
            height: 20,
            origin_x: None,
            origin_y: None,
            origin_w: None,
            origin_h: None,
        });
        let taken = take_pending_collapse().expect("pending");
        assert_eq!(taken.width, 10);
        assert!(take_pending_collapse().is_none());
    }
}
