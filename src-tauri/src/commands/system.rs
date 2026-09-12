// @author ixxxxoooo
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

/// 在 Terminal.app 中打开指定目录
///
/// 使用 `open -a Terminal <path>` 唤起系统终端并 cd 到目标目录
#[tauri::command]
pub async fn shell_open_in_terminal(path: String, plugin_id: Option<String>) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "shell.execute")?;
    tauri::async_runtime::spawn_blocking(move || {
        Command::new("open")
            .arg("-a")
            .arg("Terminal")
            .arg(&path)
            .spawn()
            .map_err(|e| format!("在终端中打开失败: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("在终端中打开任务失败: {e}"))?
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

/// 确保 macOS 通知使用 Fasty 的 Bundle ID，避免弹出 “Where is use_default?”
fn ensure_notification_application() {
    #[cfg(target_os = "macos")]
    {
        // notify-rust / mac-notification-sys 默认会查找名为 use_default 的 App，触发选应用对话框
        let _ = notify_rust::set_application(&crate::services::accessibility::current_bundle_id());
    }
}

/// 弹出系统通知
#[tauri::command]
pub fn show_notification(title: String, body: String) -> Result<(), String> {
    ensure_notification_application();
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

// ─────────────────────── 磁盘/电池/系统硬件信息 ───────────────────────

/// 磁盘信息
#[derive(Debug, Serialize, Deserialize)]
pub struct DiskInfo {
    /// 磁盘名称
    pub name: String,
    /// 挂载点
    pub mount_point: String,
    /// 总空间（字节）
    pub total_space: u64,
    /// 可用空间（字节）
    pub available_space: u64,
    /// 已用空间（字节）
    pub used_space: u64,
    /// 使用百分比
    pub usage_percent: f64,
    /// 文件系统类型
    pub file_system: String,
}

/// 获取所有磁盘信息
#[tauri::command]
pub fn get_disk_info() -> Vec<DiskInfo> {
    use sysinfo::Disks;
    let disks = Disks::new_with_refreshed_list();
    disks
        .iter()
        .map(|d| {
            let total = d.total_space();
            let available = d.available_space();
            let used = total.saturating_sub(available);
            let usage = if total > 0 {
                (used as f64 / total as f64) * 100.0
            } else {
                0.0
            };
            DiskInfo {
                name: d.name().to_string_lossy().to_string(),
                mount_point: d.mount_point().to_string_lossy().to_string(),
                total_space: total,
                available_space: available,
                used_space: used,
                usage_percent: (usage * 100.0).round() / 100.0,
                file_system: d.file_system().to_string_lossy().to_string(),
            }
        })
        .collect()
}

/// 电池信息
#[derive(Debug, Serialize, Deserialize)]
pub struct BatteryInfo {
    /// 是否有电池
    pub has_battery: bool,
    /// 电量百分比 0-100
    pub level: f64,
    /// 是否正在充电
    pub is_charging: bool,
    /// 是否已充满
    pub is_full: bool,
    /// 电源类型: battery / ac / unknown
    pub power_source: String,
    /// 预计剩余时间（分钟），-1 表示未知
    pub time_remaining: i64,
}

/// 获取电池信息（macOS pmset 命令）
#[tauri::command]
pub async fn get_battery_info() -> Result<BatteryInfo, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let output = Command::new("pmset")
            .arg("-g")
            .arg("batt")
            .output()
            .map_err(|e| format!("获取电池信息失败: {e}"))?;

        let text = String::from_utf8_lossy(&output.stdout).to_string();

        // 解析 pmset 输出
        // 格式示例: "Now drawing from 'AC Power'\n -InternalBattery-0 (id=...)	85%; charging; 0:30 remaining"
        let is_charging = text.contains("charging") && !text.contains("discharging");
        let is_full = text.contains("charged");
        let power_source = if text.contains("AC Power") {
            "ac"
        } else if text.contains("Battery Power") {
            "battery"
        } else {
            "unknown"
        };

        // 提取百分比
        let level = regex::Regex::new(r"(\d+)%")
            .ok()
            .and_then(|re| re.captures(&text))
            .and_then(|cap| cap.get(1))
            .and_then(|m| m.as_str().parse::<f64>().ok())
            .unwrap_or(0.0);

        // 提取剩余时间
        let time_remaining = regex::Regex::new(r"(\d+):(\d+) remaining")
            .ok()
            .and_then(|re| re.captures(&text))
            .map(|cap| {
                let hours: i64 = cap.get(1).unwrap().as_str().parse().unwrap_or(0);
                let mins: i64 = cap.get(2).unwrap().as_str().parse().unwrap_or(0);
                hours * 60 + mins
            })
            .unwrap_or(-1);

        let has_battery = text.contains("InternalBattery");

        Ok(BatteryInfo {
            has_battery,
            level,
            is_charging,
            is_full,
            power_source: power_source.to_string(),
            time_remaining,
        })
    })
    .await
    .map_err(|e| format!("电池信息任务失败: {e}"))?
}

/// 发送带 ID 的系统通知（用于点击回调）
///
/// 通知被点击时，通过 Tauri 事件 `notification-click` 推送通知 ID 到前端
#[tauri::command]
pub fn show_notification_with_id(
    title: String,
    body: String,
    notification_id: String,
    plugin_id: Option<String>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    use tauri::Emitter;
    let nid = notification_id.clone();
    let app2 = app.clone();

    // macOS 通知（notify-rust 支持回调有限，使用 osascript 的方案或简化处理）
    // 简化方案：发送通知并立即设置一个超时检测
    ensure_notification_application();
    notify_rust::Notification::new()
        .summary(&title)
        .body(&body)
        .appname("Fasty")
        .action("click", "打开")
        .show()
        .map_err(|e| format!("发送通知失败: {e}"))
        .map(|handle| {
            // 在单独线程等待通知交互
            std::thread::spawn(move || {
                handle.wait_for_action(|action| {
                    match action {
                        "click" | "__closed" | "default" => {
                            let _ = app2.emit("notification-click", serde_json::json!({
                                "id": nid,
                                "pluginId": plugin_id,
                                "action": action,
                            }));
                        }
                        _ => {}
                    }
                });
            });
        })?;
    Ok(())
}
