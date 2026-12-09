// @author ixxxxoooo
//! 输入模拟 API — 粘贴文本/文件、模拟键盘输入

use crate::error::AppResult;
use crate::services::permission_guard::require_permission;
use enigo::{Enigo, Keyboard, Settings, Key, Direction};
use std::thread;
use std::time::Duration;

/// 复制文本到剪贴板并模拟粘贴到外部应用
///
/// 先将文本写入系统剪贴板，再模拟 Cmd+V 粘贴操作
/// @param plugin_id 调用方插件 ID
/// @param text 要粘贴的文本
#[tauri::command]
pub fn paste_text(plugin_id: Option<String>, text: String) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "input.simulate")?;
    // 写入剪贴板
    let mut board =
        arboard::Clipboard::new().map_err(|e| format!("剪贴板初始化失败: {e}"))?;
    board
        .set_text(&text)
        .map_err(|e| format!("写入剪贴板失败: {e}"))?;

    // 短暂延迟确保剪贴板写入完成
    thread::sleep(Duration::from_millis(50));

    // 模拟 Cmd+V
    simulate_paste()?;
    Ok(())
}

/// 复制文件到剪贴板并模拟粘贴（macOS）
///
/// @param plugin_id 调用方插件 ID
/// @param path 文件路径（单个或多个）
#[tauri::command]
pub fn paste_file(plugin_id: Option<String>, path: String) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "input.simulate")?;
    // macOS: 使用 osascript 将文件路径写入剪贴板
    let script = format!(
        r#"set the clipboard to (POSIX file "{}" as alias)"#,
        path.replace('"', "\\\"")
    );
    std::process::Command::new("osascript")
        .arg("-e")
        .arg(&script)
        .output()
        .map_err(|e| format!("复制文件到剪贴板失败: {e}"))?;

    thread::sleep(Duration::from_millis(50));
    simulate_paste()?;
    Ok(())
}

/// 模拟键盘输入文本（类似输入法，逐字符输入）
///
/// @param plugin_id 调用方插件 ID
/// @param text 要输入的文本
#[tauri::command]
pub fn type_string(plugin_id: Option<String>, text: String) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "input.simulate")?;
    let mut enigo = Enigo::new(&Settings::default())
        .map_err(|e| format!("初始化输入模拟失败: {e}"))?;
    enigo
        .text(&text)
        .map_err(|e| format!("模拟输入失败: {e}"))?;
    Ok(())
}

/// 模拟 Cmd+V 粘贴操作
fn simulate_paste() -> AppResult<()> {
    let mut enigo = Enigo::new(&Settings::default())
        .map_err(|e| format!("初始化输入模拟失败: {e}"))?;
    enigo
        .key(Key::Meta, Direction::Press)
        .map_err(|e| format!("模拟按键失败: {e}"))?;
    enigo
        .key(Key::Unicode('v'), Direction::Click)
        .map_err(|e| format!("模拟按键失败: {e}"))?;
    enigo
        .key(Key::Meta, Direction::Release)
        .map_err(|e| format!("模拟按键失败: {e}"))?;
    Ok(())
}
