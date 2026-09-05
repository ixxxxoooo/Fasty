// @author ygw
//! Shell / 系统操作 API — 提供给插件的系统级能力

use serde::{Serialize, Deserialize};
use std::process::Command;

/// 系统默认程序打开文件/文件夹
///
/// @param path 文件或文件夹路径
#[tauri::command]
pub fn shell_open_path(path: String) -> Result<(), String> {
    Command::new("open")
        .arg(&path)
        .spawn()
        .map_err(|e| format!("打开文件失败: {e}"))?;
    Ok(())
}

/// 在 Finder 中显示文件
///
/// @param path 文件路径
#[tauri::command]
pub fn shell_show_in_folder(path: String) -> Result<(), String> {
    Command::new("open")
        .arg("-R")
        .arg(&path)
        .spawn()
        .map_err(|e| format!("在 Finder 中显示失败: {e}"))?;
    Ok(())
}

/// 用默认浏览器打开 URL
///
/// @param url URL 地址
#[tauri::command]
pub fn shell_open_url(url: String) -> Result<(), String> {
    Command::new("open")
        .arg(&url)
        .spawn()
        .map_err(|e| format!("打开 URL 失败: {e}"))?;
    Ok(())
}

/// 删除文件到废纸篓
///
/// @param path 文件路径
#[tauri::command]
pub fn shell_trash_item(path: String) -> Result<(), String> {
    trash::delete(&path).map_err(|e| format!("移动到废纸篓失败: {e}"))
}

/// 播放系统提示音
#[tauri::command]
pub fn shell_beep() {
    let _ = Command::new("afplay")
        .arg("/System/Library/Sounds/Tink.aiff")
        .spawn();
}

/// 弹出系统通知
///
/// @param title 通知标题
/// @param body 通知内容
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
