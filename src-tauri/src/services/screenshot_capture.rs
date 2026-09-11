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

pub fn unique_image_path(directory: &Path) -> PathBuf {
    directory.join(format!("screenshot_{}.png", uuid::Uuid::new_v4()))
}

/// 全屏截图：ScreenCaptureKit 优先，不可用时回退系统 screencapture。
pub async fn capture_fullscreen(path: PathBuf) -> Result<PathBuf, String> {
    if CAPTURING
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("A screenshot is already in progress".into());
    }
    let guard = CaptureGuard;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        let result = capture_fullscreen_blocking(&path);
        if result.is_err() {
            let _ = std::fs::remove_file(&path);
        }
        result.map(|()| path)
    })
    .await
    .map_err(|e| format!("Screenshot worker failed: {e}"))?
}

fn capture_fullscreen_blocking(path: &Path) -> Result<(), String> {
    log::info!("Fullscreen capture started");
    #[cfg(target_os = "macos")]
    {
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
    let output = Command::new("/usr/sbin/screencapture")
        .args(["-m", "-x"])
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
    fn fasty_get_window_frames(display_id: u32) -> *mut std::ffi::c_char;
    fn fasty_free_string(value: *mut std::ffi::c_char);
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
///
/// 原生侧直接返回 JSON 字符串（内存传递，无临时文件往返）。
pub fn window_frames_json(display_id: u32) -> Vec<serde_json::Value> {
    #[cfg(target_os = "macos")]
    unsafe {
        let ptr = fasty_get_window_frames(display_id);
        if ptr.is_null() {
            return Vec::new();
        }
        let json = std::ffi::CStr::from_ptr(ptr).to_string_lossy().into_owned();
        fasty_free_string(ptr);
        serde_json::from_str(&json).unwrap_or_default()
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = display_id;
        Vec::new()
    }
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
