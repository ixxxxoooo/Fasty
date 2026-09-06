// @author ixxxxoooo
//! macOS 活动窗口检测服务 — 通过 AppleScript 获取当前活动应用和窗口标题

use crate::models::ActiveWindowInfo;
use std::process::Command;

#[cfg(target_os = "macos")]
pub fn simulate_key_with_command(virtual_key: u16) {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventCreateKeyboardEvent(
            source: *const std::ffi::c_void,
            virtual_key: u16,
            key_down: bool,
        ) -> *mut std::ffi::c_void;
        fn CGEventSetFlags(event: *mut std::ffi::c_void, flags: u64);
        fn CGEventPost(tap: u32, event: *mut std::ffi::c_void);
        fn CFRelease(cf: *const std::ffi::c_void);
    }

    const CG_FLAG_COMMAND: u64 = 1 << 20;
    const K_CG_HID_EVENT_TAP: u32 = 0;

    unsafe {
        let down = CGEventCreateKeyboardEvent(std::ptr::null(), virtual_key, true);
        if !down.is_null() {
            CGEventSetFlags(down, CG_FLAG_COMMAND);
            CGEventPost(K_CG_HID_EVENT_TAP, down);
            CFRelease(down);
        }
        let up = CGEventCreateKeyboardEvent(std::ptr::null(), virtual_key, false);
        if !up.is_null() {
            CGEventSetFlags(up, CG_FLAG_COMMAND);
            CGEventPost(K_CG_HID_EVENT_TAP, up);
            CFRelease(up);
        }
    }
}

#[cfg(not(target_os = "macos"))]
pub fn simulate_key_with_command(_virtual_key: u16) {}

/// 模拟系统粘贴操作（macOS 下模拟 Cmd+V）
pub fn simulate_paste() {
    simulate_key_with_command(0x09);
}

/// 让 Fasty 应用失去焦点，macOS 自动激活上一个前台应用
///
/// 通过 dispatch_async 将 `[NSApp hide:nil]` 派发到主线程执行，
/// 确保 AppKit 调用在主线程上安全运行。
/// 调用后 macOS 会将前台焦点切换至之前活跃的应用。
///
/// 注意：`dispatch_get_main_queue()` 在 C 中是宏，展开为 `&_dispatch_main_q`，
/// 因此必须直接引用 `_dispatch_main_q` 静态符号。
#[cfg(target_os = "macos")]
pub fn deactivate_app() {
    extern "C" {
        // dispatch_get_main_queue() 是 C 宏，展开为 &_dispatch_main_q
        static _dispatch_main_q: std::ffi::c_void;
        fn dispatch_async_f(
            queue: *const std::ffi::c_void,
            context: *mut std::ffi::c_void,
            work: extern "C" fn(*mut std::ffi::c_void),
        );
    }

    extern "C" fn hide_app_on_main(_ctx: *mut std::ffi::c_void) {
        #[link(name = "objc")]
        extern "C" {
            fn objc_getClass(name: *const u8) -> *mut std::ffi::c_void;
            fn sel_registerName(name: *const u8) -> *mut std::ffi::c_void;
        }
        #[allow(improper_ctypes)]
        #[link(name = "objc")]
        extern "C" {
            fn objc_msgSend(
                obj: *mut std::ffi::c_void,
                sel: *mut std::ffi::c_void,
                ...
            ) -> *mut std::ffi::c_void;
        }
        unsafe {
            let cls = objc_getClass(b"NSApplication\0".as_ptr());
            let shared = sel_registerName(b"sharedApplication\0".as_ptr());
            let app = objc_msgSend(cls, shared);
            let hide = sel_registerName(b"hide:\0".as_ptr());
            objc_msgSend(app, hide, std::ptr::null::<std::ffi::c_void>());
        }
    }

    unsafe {
        let main_queue = &_dispatch_main_q as *const std::ffi::c_void;
        dispatch_async_f(main_queue, std::ptr::null_mut(), hide_app_on_main);
    }
}

#[cfg(not(target_os = "macos"))]
pub fn deactivate_app() {}

/// 恢复被 `deactivate_app` 隐藏的辅助窗口（如桌面便签），但不抢夺焦点
///
/// 调用 `[NSApp unhideWithoutActivation]`，仅恢复在 hide 时可见的窗口，
/// 已经通过 `hideWindow()` 隐藏的 Launcher 不会被恢复。
#[cfg(target_os = "macos")]
pub fn restore_app_windows() {
    extern "C" {
        static _dispatch_main_q: std::ffi::c_void;
        fn dispatch_async_f(
            queue: *const std::ffi::c_void,
            context: *mut std::ffi::c_void,
            work: extern "C" fn(*mut std::ffi::c_void),
        );
    }

    extern "C" fn unhide_on_main(_ctx: *mut std::ffi::c_void) {
        #[link(name = "objc")]
        extern "C" {
            fn objc_getClass(name: *const u8) -> *mut std::ffi::c_void;
            fn sel_registerName(name: *const u8) -> *mut std::ffi::c_void;
        }
        #[allow(improper_ctypes)]
        #[link(name = "objc")]
        extern "C" {
            fn objc_msgSend(
                obj: *mut std::ffi::c_void,
                sel: *mut std::ffi::c_void,
                ...
            ) -> *mut std::ffi::c_void;
        }
        unsafe {
            let cls = objc_getClass(b"NSApplication\0".as_ptr());
            let shared = sel_registerName(b"sharedApplication\0".as_ptr());
            let app = objc_msgSend(cls, shared);
            let unhide = sel_registerName(b"unhideWithoutActivation\0".as_ptr());
            objc_msgSend(app, unhide);
        }
    }

    unsafe {
        let main_queue = &_dispatch_main_q as *const std::ffi::c_void;
        dispatch_async_f(main_queue, std::ptr::null_mut(), unhide_on_main);
    }
}

#[cfg(not(target_os = "macos"))]
pub fn restore_app_windows() {}

/// 获取当前活动窗口信息（macOS）
///
/// 通过单次 AppleScript 获取前台应用名称、Bundle ID 和窗口标题（耗时从 ~200ms 降至 ~40ms）
///
/// # 返回值
/// 活动窗口信息，获取失败则返回错误
pub fn get_active_window() -> Result<ActiveWindowInfo, String> {
    let script = r#"
        tell application "System Events"
            set fp to first process whose frontmost is true
            set appName to name of fp
            set appFile to short name of fp
            try
                set bid to bundle identifier of fp
            on error
                set bid to ""
            end try
            try
                set winTitle to name of first window of fp
            on error
                set winTitle to ""
            end try
            return appName & "	" & appFile & "	" & bid & "	" & winTitle
        end tell
    "#;

    let output = Command::new("osascript")
        .args(["-e", script])
        .output()
        .map_err(|e| format!("执行 AppleScript 失败: {e}"))?;

    let line = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let parts: Vec<&str> = line.split('\t').collect();
    let app_name = parts.first().unwrap_or(&"").to_string();
    let app_file = parts.get(1).unwrap_or(&"").to_string();
    let bundle_id = parts.get(2).and_then(|s| {
        let s = s.trim();
        if s.is_empty() || s.contains("error") {
            None
        } else {
            Some(s.to_string())
        }
    });
    let window_title = parts.get(3).unwrap_or(&"").trim().to_string();

    Ok(ActiveWindowInfo {
        app_name: app_name.clone(),
        bundle_id,
        app_file: format!("{}.app", if app_file.is_empty() { &app_name } else { &app_file }),
        window_title,
    })
}

/// 获取选中的文本（通过内存级剪贴板 + enigo 极速获取，耗时从 ~450ms 降至 ~50ms）
///
/// # 注意
/// 过程临时借用系统剪贴板，随后会自动恢复原剪贴板内容。
///
/// # 返回值
/// 选中的文本内容
pub fn get_selected_text() -> Result<String, String> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| format!("初始化剪贴板失败: {e}"))?;
    let saved = clipboard.get_text().unwrap_or_default();

    // 清空剪贴板，以便精准判断是否有新文本被复制
    let _ = clipboard.clear();

    // 模拟 Cmd+C（ANSI 'C' 虚拟键位 0x08，CoreGraphics 原生极速模拟，耗时 <0.1ms，无控制台日志污染）
    simulate_key_with_command(0x08);

    // 渐进式微轮询剪贴板更新（最多 70ms，每 10ms 检查一次）：
    // 原生轻量应用 10ms 内即可捕获直接返回，Electron/重型浏览器亦能稳定捕获，兼顾极致响应与高成功率
    let mut selected = String::new();
    for _ in 0..7 {
        std::thread::sleep(std::time::Duration::from_millis(10));
        if let Ok(text) = clipboard.get_text() {
            if !text.is_empty() {
                selected = text;
                break;
            }
        }
    }

    // 恢复原剪贴板
    if !saved.is_empty() {
        let _ = clipboard.set_text(saved);
    }

    Ok(selected)
}

/// 获取 Finder 中选中的文件/文件夹路径列表
///
/// 通过 AppleScript 询问 Finder 当前 selection
pub fn get_finder_selection() -> Result<Vec<String>, String> {
    let script = r#"
        tell application "Finder"
            set sel to selection
            set pathList to {}
            repeat with item_ref in sel
                set end of pathList to POSIX path of (item_ref as alias)
            end repeat
            set AppleScript's text item delimiters to linefeed
            return pathList as text
        end tell
    "#;
    let output = Command::new("osascript")
        .args(["-e", script])
        .output()
        .map_err(|e| format!("获取 Finder 选中文件失败: {e}"))?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if stdout.is_empty() {
        return Ok(Vec::new());
    }

    let paths: Vec<String> = stdout
        .lines()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();

    Ok(paths)
}

/// 将文本写入剪贴板并模拟 Cmd+V 粘贴替换当前选中文本
///
/// 完整流程：写入剪贴板 → 让 Fasty 失焦 → 等待焦点切换 → 模拟 Cmd+V → 恢复辅助窗口
///
/// @param text 要回填替换的文本内容
pub fn paste_and_replace_text(text: &str) -> Result<(), String> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| format!("初始化剪贴板失败: {e}"))?;
    clipboard.set_text(text.to_string()).map_err(|e| format!("写入剪贴板失败: {e}"))?;

    // 让 Fasty 应用失焦，macOS 自动激活前一个前台应用
    deactivate_app();

    // 等待焦点切换完成
    std::thread::sleep(std::time::Duration::from_millis(120));

    // 模拟 Cmd+V（ANSI 'V' 虚拟键位 0x09，CoreGraphics 原生极速模拟）
    simulate_key_with_command(0x09);

    // 短暂延时后恢复被隐藏的辅助窗口（如桌面便签），但不抢夺焦点
    std::thread::sleep(std::time::Duration::from_millis(100));
    restore_app_windows();

    Ok(())
}



