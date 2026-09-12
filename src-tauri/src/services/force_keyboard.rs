// @author ixxxxoooo
//! 强制键盘：Launcher 显示时切换到用户指定输入源，隐藏时恢复

use crate::services::settings_service;
use log::{info, warn};
use serde::Deserialize;
use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// 键盘输入源（供设置页下拉）
#[derive(Debug, Clone, serde::Serialize, Deserialize)]
pub struct KeyboardSource {
    pub id: String,
    pub name: String,
}

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_list_keyboard_sources() -> *mut c_char;
    fn fasty_current_keyboard_source_id() -> *mut c_char;
    fn fasty_select_keyboard_source(source_id: *const c_char) -> i32;
    fn fasty_force_keyboard_apply_after_ms(source_id: *const c_char, delay_ms: i32);
    fn fasty_force_keyboard_free(s: *mut c_char);
}

/// 隐藏前保存的输入源 ID（仅本次强制切换后有效）
static PREVIOUS_SOURCE: Mutex<Option<String>> = Mutex::new(None);

/// 切换输入法可能短暂丢焦；此时间点前忽略 launcher 失焦隐藏
static SUPPRESS_HIDE_UNTIL: Mutex<Option<Instant>> = Mutex::new(None);

/// 从 C 字符串指针安全接管并释放
#[cfg(target_os = "macos")]
unsafe fn take_cstr(ptr: *mut c_char) -> Option<String> {
    if ptr.is_null() {
        return None;
    }
    let s = unsafe { CStr::from_ptr(ptr) }
        .to_string_lossy()
        .into_owned();
    unsafe { fasty_force_keyboard_free(ptr) };
    Some(s)
}

/// 列出系统已启用的键盘输入源
pub fn list_keyboard_sources() -> Vec<KeyboardSource> {
    #[cfg(target_os = "macos")]
    {
        let ptr = unsafe { fasty_list_keyboard_sources() };
        let Some(json) = (unsafe { take_cstr(ptr) }) else {
            return Vec::new();
        };
        match serde_json::from_str::<Vec<KeyboardSource>>(&json) {
            Ok(list) => list,
            Err(e) => {
                warn!("force_keyboard: 解析输入源列表失败: {e}");
                Vec::new()
            }
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        Vec::new()
    }
}

/// 读取当前输入源 ID
fn current_source_id() -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        let ptr = unsafe { fasty_current_keyboard_source_id() };
        unsafe { take_cstr(ptr) }
    }
    #[cfg(not(target_os = "macos"))]
    {
        None
    }
}

/// 切换到指定输入源（主线程）
fn select_source(source_id: &str) -> bool {
    if source_id.is_empty() {
        return false;
    }
    #[cfg(target_os = "macos")]
    {
        let Ok(c) = CString::new(source_id) else {
            warn!("force_keyboard: 输入源 ID 含非法字符");
            return false;
        };
        let status = unsafe { fasty_select_keyboard_source(c.as_ptr()) };
        if status != 0 {
            warn!("force_keyboard: 切换输入源失败 status={status} id={source_id}");
            return false;
        }
        true
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = source_id;
        false
    }
}

/// 延迟再切一次，覆盖 WebView 获焦后的「按文档恢复输入法」
fn select_source_after_ms(source_id: &str, delay_ms: i32) {
    if source_id.is_empty() {
        return;
    }
    #[cfg(target_os = "macos")]
    {
        let Ok(c) = CString::new(source_id) else {
            return;
        };
        unsafe { fasty_force_keyboard_apply_after_ms(c.as_ptr(), delay_ms) };
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (source_id, delay_ms);
    }
}

/// 短暂抑制失焦隐藏（覆盖延迟切换窗口）
fn arm_hide_suppress() {
    if let Ok(mut guard) = SUPPRESS_HIDE_UNTIL.lock() {
        *guard = Some(Instant::now() + Duration::from_millis(400));
    }
}

/// 当前是否应忽略 launcher 失焦隐藏
pub fn should_suppress_focus_hide() -> bool {
    match SUPPRESS_HIDE_UNTIL.lock() {
        Ok(guard) => guard.map(|until| Instant::now() < until).unwrap_or(false),
        Err(_) => false,
    }
}

/// 读取已配置的强制键盘 ID；空 = 不切换
pub fn configured_force_keyboard() -> Option<String> {
    let target = settings_service::get_setting("force_keyboard").unwrap_or_default();
    let target = target.trim().to_string();
    if target.is_empty() {
        None
    } else {
        Some(target)
    }
}

/// 执行强制切换（可重复调用；首次调用会记住原输入源以便恢复）
pub fn apply_force_keyboard() {
    let Some(target) = configured_force_keyboard() else {
        return;
    };

    arm_hide_suppress();

    let current = current_source_id();
    if current.as_deref() == Some(target.as_str()) {
        // 仍做一次延迟加固：WKWebView 获焦后可能把输入法拨回去
        select_source_after_ms(&target, 80);
        select_source_after_ms(&target, 180);
        return;
    }

    if let Some(cur) = current {
        if let Ok(mut guard) = PREVIOUS_SOURCE.lock() {
            // 只在尚未记住时写入，避免多次 apply 把 previous 覆盖成目标键盘
            if guard.is_none() {
                *guard = Some(cur);
            }
        }
    }

    if select_source(&target) {
        info!("force_keyboard: 已切换到 {target}");
    }
    // WebView 搜索框获焦通常晚于窗口 show，多拍几次确保真正生效
    select_source_after_ms(&target, 50);
    select_source_after_ms(&target, 120);
    select_source_after_ms(&target, 250);
}

/// Launcher 显示时调用（须在 show/focus 之后）
pub fn apply_on_launcher_show() {
    apply_force_keyboard();
}

/// Launcher 隐藏时：恢复强制切换前的输入源
pub fn restore_on_launcher_hide() {
    let previous = match PREVIOUS_SOURCE.lock() {
        Ok(mut guard) => guard.take(),
        Err(e) => {
            warn!("force_keyboard: 读取上次输入源失败: {e}");
            None
        }
    };
    let Some(prev) = previous else {
        return;
    };
    if select_source(&prev) {
        info!("force_keyboard: 已恢复输入源 {prev}");
    }
}
