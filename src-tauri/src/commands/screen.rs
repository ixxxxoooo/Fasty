// @author ygw
//! 屏幕操作 API — 显示器信息、鼠标位置、截图、取色

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

/// 显示器信息
#[derive(Debug, Serialize, Deserialize)]
pub struct DisplayInfo {
    pub name: Option<String>,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub scale_factor: f64,
}

/// 获取主显示器信息
#[tauri::command]
pub fn get_primary_display(app: AppHandle) -> Result<DisplayInfo, String> {
    let win = app
        .get_webview_window("launcher")
        .ok_or("找不到主窗口")?;
    let monitor = win
        .primary_monitor()
        .map_err(|e| format!("获取主显示器失败: {e}"))?
        .ok_or("无主显示器")?;
    let size = monitor.size();
    let pos = monitor.position();
    Ok(DisplayInfo {
        name: monitor.name().map(|s| s.to_string()),
        width: size.width,
        height: size.height,
        x: pos.x,
        y: pos.y,
        scale_factor: monitor.scale_factor(),
    })
}

/// 获取所有显示器信息
#[tauri::command]
pub fn get_all_displays(app: AppHandle) -> Result<Vec<DisplayInfo>, String> {
    let win = app
        .get_webview_window("launcher")
        .ok_or("找不到主窗口")?;
    let monitors = win
        .available_monitors()
        .map_err(|e| format!("获取显示器列表失败: {e}"))?;
    Ok(monitors
        .into_iter()
        .map(|m| {
            let size = m.size();
            let pos = m.position();
            DisplayInfo {
                name: m.name().map(|s| s.to_string()),
                width: size.width,
                height: size.height,
                x: pos.x,
                y: pos.y,
                scale_factor: m.scale_factor(),
            }
        })
        .collect())
}

/// 鼠标位置
#[derive(Debug, Serialize, Deserialize)]
pub struct CursorPosition {
    pub x: f64,
    pub y: f64,
}

/// 获取鼠标当前位置
#[tauri::command]
pub fn get_cursor_position() -> Result<CursorPosition, String> {
    // macOS: 使用 AppleScript 获取鼠标位置
    let output = std::process::Command::new("osascript")
        .arg("-e")
        .arg(
            r#"tell application "System Events"
                set mousePos to do shell script "python3 -c 'import Quartz; pos = Quartz.NSEvent.mouseLocation(); print(f\"{pos.x},{Quartz.CGDisplayPixelsHigh(Quartz.CGMainDisplayID()) - pos.y}\")'"
            end tell"#,
        )
        .output()
        .map_err(|e| format!("获取鼠标位置失败: {e}"))?;

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let parts: Vec<&str> = stdout.split(',').collect();
    if parts.len() == 2 {
        let x: f64 = parts[0].parse().unwrap_or(0.0);
        let y: f64 = parts[1].parse().unwrap_or(0.0);
        Ok(CursorPosition { x, y })
    } else {
        Err("解析鼠标位置失败".to_string())
    }
}

/// 屏幕截图（macOS screencapture 命令）
///
/// @param save_path 可选保存路径，不传则返回临时文件路径
/// @returns 截图文件路径
#[tauri::command]
pub fn screen_capture(save_path: Option<String>) -> Result<String, String> {
    let path = save_path.unwrap_or_else(|| {
        let tmp = std::env::temp_dir().join(format!("fasty_capture_{}.png", chrono::Utc::now().timestamp_millis()));
        tmp.to_string_lossy().to_string()
    });

    // -i 交互模式（用户框选），-s 选区截图
    let status = std::process::Command::new("screencapture")
        .arg("-i")
        .arg("-s")
        .arg(&path)
        .status()
        .map_err(|e| format!("截图失败: {e}"))?;

    if status.success() && std::path::Path::new(&path).exists() {
        Ok(path)
    } else {
        Err("用户取消截图或截图失败".to_string())
    }
}
