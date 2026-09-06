// @author ixxxxoooo
//! 屏幕操作 API — 显示器信息、鼠标位置、截图、取色

use crate::services::permission_guard::require_permission;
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
/// @param plugin_id 调用方插件 ID
/// @param save_path 可选保存路径，不传则返回临时文件路径
/// @returns 截图文件路径
#[tauri::command]
pub fn screen_capture(plugin_id: Option<String>, save_path: Option<String>) -> Result<String, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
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

/// 屏幕取色器 — macOS 使用 NSColorSampler (通过 osascript 调用)
#[tauri::command]
pub async fn screen_color_pick(plugin_id: Option<String>) -> Result<crate::models::ColorPickResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    let script = r#"
        use framework "AppKit"
        set colorSampler to current application's NSColorSampler's alloc()'s init()
        set theColor to colorSampler's show()
        if theColor is missing value then
            error "用户取消了取色"
        end if
        set theColor to theColor's colorUsingColorSpace:(current application's NSColorSpace's sRGBColorSpace())
        set r to (theColor's redComponent()) * 255 as integer
        set g to (theColor's greenComponent()) * 255 as integer
        set b to (theColor's blueComponent()) * 255 as integer
        return (r as text) & "," & (g as text) & "," & (b as text)
    "#;

    let output = std::process::Command::new("osascript")
        .arg("-l")
        .arg("AppleScript")
        .arg("-e")
        .arg(script)
        .output()
        .map_err(|e| format!("启动取色器失败: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("取色失败: {stderr}"));
    }

    let result = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let parts: Vec<&str> = result.split(',').collect();
    if parts.len() != 3 {
        return Err("解析颜色值失败".into());
    }

    let r: u8 = parts[0].parse().map_err(|_| "解析 R 失败")?;
    let g: u8 = parts[1].parse().map_err(|_| "解析 G 失败")?;
    let b: u8 = parts[2].parse().map_err(|_| "解析 B 失败")?;

    Ok(crate::models::ColorPickResult {
        hex: format!("#{:02X}{:02X}{:02X}", r, g, b),
        rgb: format!("rgb({r}, {g}, {b})"),
        r,
        g,
        b,
    })
}
