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

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_capture_display(path: *const std::ffi::c_char) -> i32;
    fn fasty_capture_display_image(display_id: u32) -> *mut std::ffi::c_void;
    fn fasty_image_release(image: *mut std::ffi::c_void);
    fn fasty_display_id_under_cursor() -> u32;
    fn fasty_get_window_frames(path: *const std::ffi::c_char, display_id: u32) -> i32;
}

/// 捕获指定显示器整屏为内存 CGImageRef（已 retain），供原生覆盖层零磁盘使用。
///
/// 返回空指针表示失败或 SCK 不可用。调用方负责用 `fasty_image_release` 释放。
/// 该函数在阻塞工作线程执行，与 `capture` 共用 CAPTURING 串行锁。
pub fn capture_display_image(display_id: u32) -> Result<usize, String> {
    if CAPTURING
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("A screenshot is already in progress".into());
    }
    let _guard = CaptureGuard;
    #[cfg(target_os = "macos")]
    let raw = unsafe { fasty_capture_display_image(display_id) };
    #[cfg(not(target_os = "macos"))]
    let raw: *mut std::ffi::c_void = std::ptr::null_mut();
    if raw.is_null() {
        return Err("Screen capture failed; check Screen Recording permission".into());
    }
    Ok(raw as usize)
}

/// 释放内存 CGImageRef（来自 `capture_display_image`）
pub fn release_image(raw: usize) {
    #[cfg(target_os = "macos")]
    unsafe {
        fasty_image_release(raw as *mut std::ffi::c_void);
    }
}

/// 获取目标显示器上可见窗口帧（物理像素，左上角原点），供覆盖层吸附与点击选窗。
pub fn window_frames_json(display_id: u32) -> Vec<serde_json::Value> {
    let tmp = unique_image_path(&std::env::temp_dir());
    let tmp_str = tmp.clone();
    let status = std::thread::spawn(move || {
        #[cfg(target_os = "macos")]
        {
            let path_c =
                std::ffi::CString::new(tmp_str.to_string_lossy().as_bytes()).unwrap_or_default();
            unsafe { fasty_get_window_frames(path_c.as_ptr(), display_id) }
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = (&tmp_str, display_id);
            1
        }
    })
    .join()
    .unwrap_or(1);
    let data = if status == 0 && tmp.is_file() {
        std::fs::read_to_string(&tmp).unwrap_or_default()
    } else {
        String::new()
    };
    let _ = std::fs::remove_file(&tmp);
    serde_json::from_str(&data).unwrap_or_default()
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
