// @author ygw
//! Shell / 系统操作 API — 提供给插件的系统级能力

use crate::services::permission_guard::require_permission;
use serde::{Deserialize, Serialize};
use std::process::Command;

/// 系统默认程序打开文件/文件夹
#[tauri::command]
pub async fn shell_open_path(path: String, plugin_id: Option<String>) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "shell.execute")?;
    tauri::async_runtime::spawn_blocking(move || {
        Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("打开文件失败: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("打开文件任务失败: {e}"))?
}

/// 在 Finder 中显示文件
#[tauri::command]
pub async fn shell_show_in_folder(path: String, plugin_id: Option<String>) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "shell.execute")?;
    tauri::async_runtime::spawn_blocking(move || {
        Command::new("open")
            .arg("-R")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("在 Finder 中显示失败: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("显示文件任务失败: {e}"))?
}

/// 用默认浏览器打开 URL
#[tauri::command]
pub async fn shell_open_url(url: String, plugin_id: Option<String>) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "shell.execute")?;
    tauri::async_runtime::spawn_blocking(move || {
        Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("打开 URL 失败: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("打开 URL 任务失败: {e}"))?
}

/// 删除文件到废纸篓
#[tauri::command]
pub async fn shell_trash_item(path: String, plugin_id: Option<String>) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "shell.execute")?;
    tauri::async_runtime::spawn_blocking(move || {
        trash::delete(&path).map_err(|e| format!("移动到废纸篓失败: {e}"))
    })
    .await
    .map_err(|e| format!("废纸篓任务失败: {e}"))?
}

/// 播放系统提示音
#[tauri::command]
pub fn shell_beep() {
    let _ = Command::new("afplay")
        .arg("/System/Library/Sounds/Tink.aiff")
        .spawn();
}

/// 弹出系统通知
#[tauri::command]
pub fn show_notification(title: String, body: String) -> Result<(), String> {
    notify_rust::Notification::new()
        .summary(&title)
        .body(&body)
        .appname("Fasty")
        .show()
        .map_err(|e| format!("发送通知失败: {e}"))?;
    Ok(())
}

/// 获取特殊目录路径
///
/// @param name 目录名称：home / desktop / downloads / documents / temp / pictures / music / videos / app_data
#[tauri::command]
pub fn get_path(name: String) -> Result<String, String> {
    let path = match name.as_str() {
        "home" => dirs::home_dir(),
        "desktop" => dirs::desktop_dir(),
        "downloads" => dirs::download_dir(),
        "documents" => dirs::document_dir(),
        "pictures" => dirs::picture_dir(),
        "music" => dirs::audio_dir(),
        "videos" => dirs::video_dir(),
        "temp" => Some(std::env::temp_dir()),
        "app_data" => dirs::data_dir(),
        "cache" => dirs::cache_dir(),
        "config" => dirs::config_dir(),
        _ => return Err(format!("未知目录名称: {name}")),
    };
    path.map(|p| p.to_string_lossy().to_string())
        .ok_or_else(|| format!("无法获取目录: {name}"))
}

/// 获取文件/扩展名的系统图标（base64 PNG）
///
/// @param path 文件路径或扩展名（如 ".txt"、"folder"）
#[tauri::command]
pub fn get_file_icon(path: String) -> Option<String> {
    // 复用 app_scanner 的 sips 机制
    crate::services::app_scanner::get_app_icon_base64(&path)
}

/// 平台信息
#[derive(Debug, Serialize, Deserialize)]
pub struct PlatformInfo {
    pub os: String,
    pub arch: String,
    pub family: String,
}

/// 获取系统平台信息
#[tauri::command]
pub fn get_platform() -> PlatformInfo {
    PlatformInfo {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        family: std::env::consts::FAMILY.to_string(),
    }
}

/// 获取 Fasty 应用版本
#[tauri::command]
pub fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// 读取当前 Finder 窗口路径（macOS）
#[tauri::command]
pub async fn read_current_folder_path() -> Result<String, String> {
    let script = r#"
        tell application "System Events"
            set frontApp to name of first application process whose frontmost is true
        end tell
        if frontApp is "Finder" then
            tell application "Finder"
                if (count of windows) > 0 then
                    set theFolder to (target of front window) as alias
                    return POSIX path of theFolder
                end if
            end tell
        end if
        return ""
    "#;

    tauri::async_runtime::spawn_blocking(move || {
        let output = Command::new("osascript")
            .arg("-e")
            .arg(script)
            .output()
            .map_err(|e| format!("读取 Finder 路径失败: {e}"))?;
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    })
    .await
    .map_err(|e| format!("读取 Finder 任务失败: {e}"))?
}

/// 读取当前浏览器窗口 URL（支持 Safari/Chrome/Edge）
#[tauri::command]
pub async fn read_current_browser_url() -> Result<String, String> {
    let script = r#"
        tell application "System Events"
            set frontApp to name of first application process whose frontmost is true
        end tell
        if frontApp is "Safari" then
            tell application "Safari"
                if (count of windows) > 0 then
                    return URL of current tab of front window
                end if
            end tell
        else if frontApp is "Google Chrome" then
            tell application "Google Chrome"
                if (count of windows) > 0 then
                    return URL of active tab of front window
                end if
            end tell
        else if frontApp is "Microsoft Edge" then
            tell application "Microsoft Edge"
                if (count of windows) > 0 then
                    return URL of active tab of front window
                end if
            end tell
        end if
        return ""
    "#;

    tauri::async_runtime::spawn_blocking(move || {
        let output = Command::new("osascript")
            .arg("-e")
            .arg(script)
            .output()
            .map_err(|e| format!("读取浏览器 URL 失败: {e}"))?;
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    })
    .await
    .map_err(|e| format!("读取浏览器任务失败: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_get_platform() {
        let info = get_platform();
        assert_eq!(info.os, "macos");
        assert!(!info.arch.is_empty());
        assert_eq!(info.family, "unix");
    }

    #[test]
    fn test_get_app_version() {
        let version = get_app_version();
        assert!(!version.is_empty());
        assert_eq!(version, "0.1.0");
    }

    #[test]
    fn test_get_path_home() {
        let home = get_path("home".to_string());
        assert!(home.is_ok());
        assert!(!home.unwrap().is_empty());
    }

    #[test]
    fn test_get_path_desktop() {
        let desktop = get_path("desktop".to_string());
        assert!(desktop.is_ok());
    }

    #[test]
    fn test_get_path_temp() {
        let temp = get_path("temp".to_string());
        assert!(temp.is_ok());
        assert!(!temp.unwrap().is_empty());
    }

    #[test]
    fn test_get_path_unknown() {
        let result = get_path("nonexistent".to_string());
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("未知目录名称"));
    }
}
