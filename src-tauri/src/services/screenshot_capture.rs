// @author ixxxxoooo
//! 截图执行统一放在阻塞工作线程；区域模式先冻结再框选，禁止并发捕获。
use crate::error::AppResult;
use crate::services::editor_geometry::{anchor_from_drag, ContentAnchor};
use std::{
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicBool, Ordering},
};
static CAPTURING: AtomicBool = AtomicBool::new(false);
struct CaptureGuard;
impl Drop for CaptureGuard {
    fn drop(&mut self) {
        CAPTURING.store(false, Ordering::Release);
    }
}

#[derive(Clone, Copy, Debug)]
pub enum CaptureMode {
    Area,
    Window,
    Fullscreen,
}

/// 截图产物：路径 + 可选内容锚点（用于编辑窗原位打开）
#[derive(Clone, Debug)]
pub struct CapturedImage {
    pub path: PathBuf,
    pub anchor: Option<ContentAnchor>,
}

pub fn unique_image_path(directory: &Path) -> PathBuf {
    directory.join(format!("screenshot_{}.png", uuid::Uuid::new_v4()))
}

pub async fn capture(mode: CaptureMode, path: PathBuf) -> AppResult<CapturedImage> {
    if CAPTURING
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("A screenshot is already in progress".into());
    }
    let guard = CaptureGuard;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        let result = capture_blocking(mode, &path);
        if result.is_err() {
            let _ = std::fs::remove_file(&path);
        }
        result.map(|anchor| CapturedImage { path, anchor })
    })
    .await
    .map_err(|e| format!("Screenshot worker failed: {e}"))?
}

fn capture_blocking(mode: CaptureMode, path: &Path) -> AppResult<Option<ContentAnchor>> {
    log::info!("Screenshot capture started: {mode:?}");

    // macOS：区域/窗口统一走多屏冻结层（窗口吸附 + 框选），窗口模式失败再回退系统取景 UI。
    #[cfg(target_os = "macos")]
    if matches!(mode, CaptureMode::Area | CaptureMode::Window) {
        let window_only = matches!(mode, CaptureMode::Window);
        match capture_area_frozen(path, window_only) {
            Ok(anchor) => return Ok(anchor),
            Err(error) if window_only => {
                log::warn!("Freeze window capture failed; falling back to system UI: {error}");
            }
            Err(error) => return Err(error),
        }
    }

    let capture_result = (|| -> Result<(), String> {
        #[cfg(target_os = "macos")]
        if matches!(mode, CaptureMode::Fullscreen) {
            let path_c = std::ffi::CString::new(path.to_string_lossy().as_bytes())
                .map_err(|e| e.to_string())?;
            // 原生回调负责超时后释放对象，不再向已过期的目标文件写入。
            let status = unsafe { fasty_capture_display(path_c.as_ptr()) };
            if status == 0 {
                return Ok(());
            }
            if status != 1 {
                return Err("Screen capture failed; check Screen Recording permission".into());
            }
            log::info!("ScreenCaptureKit unavailable; using system screencapture");
        }
        let args: &[&str] = match mode {
            CaptureMode::Area => &["-i", "-s", "-x"],
            CaptureMode::Window => &["-i", "-w", "-x"],
            CaptureMode::Fullscreen => &["-m", "-x"],
        };
        let output = Command::new("/usr/sbin/screencapture")
            .args(args)
            .arg(path)
            .output()
            .map_err(|e| format!("Could not start system screenshot: {e}"))?;
        if output.status.success() && path.is_file() {
            return Ok(());
        }
        if !output.status.success() {
            log::warn!(
                "System screenshot exited {:?}: {}",
                output.status.code(),
                String::from_utf8_lossy(&output.stderr)
            );
        }
        Err("用户取消截图或截图失败 / Screenshot cancelled or failed".into())
    })();

    capture_result?;
    Ok(None)
}

/// macOS 冻结截图：多屏静帧 → 窗口吸附/框选 → 裁剪；锚点为 Cocoa 全局点坐标。
#[cfg(target_os = "macos")]
fn capture_area_frozen(path: &Path, window_only: bool) -> AppResult<Option<ContentAnchor>> {
    let path_c =
        std::ffi::CString::new(path.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
    let mut x = 0.0_f64;
    let mut y = 0.0_f64;
    let mut w = 0.0_f64;
    let mut h = 0.0_f64;
    let status = unsafe {
        fasty_freeze_area_capture(
            path_c.as_ptr(),
            window_only as i32,
            &mut x,
            &mut y,
            &mut w,
            &mut h,
        )
    };
    match status {
        0 => {
            if !path.is_file() {
                return Err("Freeze capture produced no file".into());
            }
            let anchor = anchor_from_drag((x, y), (x + w, y + h))
                .ok_or_else(|| "Selection too small / 选区过小".to_string())?;
            log::info!(
                "Freeze area capture ok: anchor=({x:.1},{y:.1} {w:.1}x{h:.1}) path={}",
                path.display()
            );
            Ok(Some(anchor))
        }
        1 => Err("用户取消截图或截图失败 / Screenshot cancelled or failed".into()),
        _ => Err("Screen capture failed; check Screen Recording permission".into()),
    }
}

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_capture_display(path: *const std::ffi::c_char) -> i32;
    fn fasty_freeze_area_capture(
        path: *const std::ffi::c_char,
        window_only: i32,
        out_x: *mut f64,
        out_y: *mut f64,
        out_w: *mut f64,
        out_h: *mut f64,
    ) -> i32;
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rapid_captures_never_share_a_filename() {
        let dir = Path::new("/tmp");
        let paths: std::collections::HashSet<_> =
            (0..1000).map(|_| unique_image_path(dir)).collect();
        assert_eq!(paths.len(), 1000);
    }
}
