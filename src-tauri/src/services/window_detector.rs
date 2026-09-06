// @author ixxxxoooo
//! macOS 活动窗口检测服务 — 通过 AppleScript 获取当前活动应用和窗口标题

use crate::models::ActiveWindowInfo;
use std::process::Command;

/// 获取当前活动窗口信息（macOS）
///
/// 通过 AppleScript 获取前台应用名称、Bundle ID 和窗口标题
///
/// # 返回值
/// 活动窗口信息，获取失败则返回错误
pub fn get_active_window() -> Result<ActiveWindowInfo, String> {
    // 获取前台应用信息
    let app_script = r#"
        tell application "System Events"
            set fp to first process whose frontmost is true
            set appName to name of fp
            set appFile to short name of fp
            return appName & "|" & appFile
        end tell
    "#;

    let app_output = Command::new("osascript")
        .args(["-e", app_script])
        .output()
        .map_err(|e| format!("执行 AppleScript 失败: {e}"))?;

    let app_info = String::from_utf8_lossy(&app_output.stdout).trim().to_string();
    let parts: Vec<&str> = app_info.splitn(2, '|').collect();
    let app_name = parts.first().unwrap_or(&"").to_string();
    let app_file = if parts.len() > 1 {
        parts[1].to_string()
    } else {
        app_name.clone()
    };

    // 获取 Bundle ID
    let bid_script = format!(
        r#"id of application "{}" "#,
        app_name.replace('"', "\\\"")
    );
    let bid_output = Command::new("osascript")
        .args(["-e", &bid_script])
        .output()
        .ok();
    let bundle_id = bid_output
        .and_then(|o| {
            let s = String::from_utf8_lossy(&o.stdout).trim().to_string();
            if s.is_empty() || s.contains("error") {
                None
            } else {
                Some(s)
            }
        });

    // 获取窗口标题
    let title_script = r#"
        tell application "System Events"
            set fp to first process whose frontmost is true
            try
                set winTitle to name of first window of fp
                return winTitle
            on error
                return ""
            end try
        end tell
    "#;

    let title_output = Command::new("osascript")
        .args(["-e", title_script])
        .output()
        .map_err(|e| format!("获取窗口标题失败: {e}"))?;

    let window_title = String::from_utf8_lossy(&title_output.stdout).trim().to_string();

    Ok(ActiveWindowInfo {
        app_name,
        bundle_id,
        app_file: format!("{}.app", app_file),
        window_title,
    })
}

/// 获取选中的文本（通过模拟 Cmd+C 并读取剪贴板）
///
/// # 注意
/// 这会修改系统剪贴板内容。调用前应保存当前剪贴板。
///
/// # 返回值
/// 选中的文本内容
pub fn get_selected_text() -> Result<String, String> {
    // 保存当前剪贴板
    let save_output = Command::new("pbpaste")
        .output()
        .map_err(|e| format!("读取剪贴板失败: {e}"))?;
    let saved = String::from_utf8_lossy(&save_output.stdout).to_string();

    // 模拟 Cmd+C
    let copy_script = r#"
        tell application "System Events"
            keystroke "c" using command down
        end tell
        delay 0.15
    "#;
    let _ = Command::new("osascript")
        .args(["-e", copy_script])
        .output()
        .map_err(|e| format!("模拟复制失败: {e}"))?;

    // 短暂等待剪贴板更新
    std::thread::sleep(std::time::Duration::from_millis(100));

    // 读取新剪贴板内容
    let new_output = Command::new("pbpaste")
        .output()
        .map_err(|e| format!("读取剪贴板失败: {e}"))?;
    let selected = String::from_utf8_lossy(&new_output.stdout).to_string();

    // 恢复原剪贴板（使用 pbcopy）
    let mut child = Command::new("pbcopy")
        .stdin(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("恢复剪贴板失败: {e}"))?;
    if let Some(ref mut stdin) = child.stdin {
        use std::io::Write;
        let _ = stdin.write_all(saved.as_bytes());
    }
    let _ = child.wait();

    if selected == saved {
        // 剪贴板未变化，可能没有选中文本
        Ok(String::new())
    } else {
        Ok(selected)
    }
}
