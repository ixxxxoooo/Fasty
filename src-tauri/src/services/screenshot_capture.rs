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

/// 获取光标所在显示器的物理 ID
pub fn display_id_under_cursor() -> u32 {
    #[cfg(target_os = "macos")]
    unsafe {
        fasty_display_id_under_cursor()
    }
    #[cfg(not(target_os = "macos"))]
    {
        0
    }
}

/// 捕获指定显示器整屏（ScreenCaptureKit 优先），SCK 不可用时降级 `screencapture -D <id>`。
///
/// 与 `capture` 共用 CAPTURING 串行锁，禁止与框选截图并发。
pub async fn capture_display(display_id: u32, path: PathBuf) -> Result<PathBuf, String> {
    if CAPTURING
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("A screenshot is already in progress".into());
    }
    let guard = CaptureGuard;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        capture_display_blocking(display_id, &path)?;
        Ok(path)
    })
    .await
    .map_err(|e| format!("Screenshot worker failed: {e}"))?
}

fn capture_display_blocking(display_id: u32, path: &Path) -> Result<(), String> {
    log::info!("Screen capture overlay started for display {display_id}");
    #[cfg(target_os = "macos")]
    {
        let path_c =
            std::ffi::CString::new(path.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
        let status = unsafe { fasty_capture_display_at(path_c.as_ptr(), display_id) };
        if status == 0 {
            return Ok(());
        }
        if status != 1 {
            return Err("Screen capture failed; check Screen Recording permission".into());
        }
        log::info!("ScreenCaptureKit unavailable; using system screencapture -D");
        let id = display_id.to_string();
        let output = Command::new("/usr/sbin/screencapture")
            .args(["-x", "-D", &id])
            .arg(path)
            .output()
            .map_err(|e| format!("Could not start system screenshot: {e}"))?;
        if output.status.success() && path.is_file() {
            return Ok(());
        }
        log::warn!(
            "System screenshot exited {:?}: {}",
            output.status.code(),
            String::from_utf8_lossy(&output.stderr)
        );
        return Err("用户取消截图或截图失败 / Screenshot cancelled or failed".into());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (display_id, path);
        Err("Screen capture requires macOS".into())
    }
}

/// 获取目标显示器上可见窗口帧列表，写为 JSON 文件（物理像素、左上角原点）。
pub fn window_frames(display_id: u32, json_path: &Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let path_c =
            std::ffi::CString::new(json_path.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
        let status = unsafe { fasty_get_window_frames(path_c.as_ptr(), display_id) };
        if status == 0 && json_path.is_file() {
            return Ok(());
        }
        if status == 1 {
            // macOS < 14 无 SCK 窗口帧，返回空列表由前端静默降级
            return Ok(());
        }
        Err("Failed to enumerate windows; check Screen Recording permission".into())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (display_id, json_path);
        Ok(())
    }
}

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_capture_display(path: *const std::ffi::c_char) -> i32;
    fn fasty_capture_display_at(path: *const std::ffi::c_char, display_id: u32) -> i32;
    fn fasty_display_id_under_cursor() -> u32;
    fn fasty_get_window_frames(path: *const std::ffi::c_char, display_id: u32) -> i32;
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
