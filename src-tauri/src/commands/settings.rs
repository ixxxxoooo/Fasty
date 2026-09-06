// @author ixxxxoooo
//! 设置相关 Tauri 命令

use crate::models::SettingItem;
use crate::services::settings_service;

/// 获取指定设置
#[tauri::command]
pub fn get_setting(key: String) -> Option<String> {
    settings_service::get_setting(&key)
}

/// 写入设置
#[tauri::command]
pub fn set_setting(key: String, value: String) {
    settings_service::set_setting(&key, &value);
}

/// 获取全部设置
#[tauri::command]
pub fn get_all_settings() -> Vec<SettingItem> {
    settings_service::get_all_settings()
}

/// 重置指定设置
#[tauri::command]
pub fn reset_setting(key: String) {
    settings_service::reset_setting(&key);
}
