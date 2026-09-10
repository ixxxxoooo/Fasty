// @author ixxxxoooo
//! 截图执行统一放在阻塞工作线程；交互仍交给 macOS，禁止并发框选。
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

pub fn unique_image_path(directory: &Path) -> PathBuf {
    directory.join(format!("screenshot_{}.png", uuid::Uuid::new_v4()))
}

pub async fn capture(mode: CaptureMode, path: PathBuf) -> Result<PathBuf, String> {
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
        result.map(|()| path)
    })
    .await
    .map_err(|e| format!("Screenshot worker failed: {e}"))?
}

fn capture_blocking(mode: CaptureMode, path: &Path) -> Result<(), String> {
    log::info!("Screenshot capture started: {mode:?}");
    #[cfg(target_os = "macos")]
    if matches!(mode, CaptureMode::Fullscreen) {
        let path_c =
            std::ffi::CString::new(path.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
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
}

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_capture_display(path: *const std::ffi::c_char) -> i32;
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
