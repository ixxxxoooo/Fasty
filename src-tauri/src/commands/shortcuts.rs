// @author ygw
//! 快捷键相关 Tauri 命令

use crate::models::PluginShortcut;
use crate::services::shortcut_service;
use tauri::AppHandle;

/// 获取当前唤起 Launcher 的全局快捷键
#[tauri::command]
pub fn get_launcher_shortcut() -> String {
    shortcut_service::get_launcher_shortcut()
}

/// 更新唤起 Launcher 的全局快捷键
///
/// # 参数
/// - `shortcut`: 新快捷键，如 "Option+Space"
///
/// # 返回值
/// 规范化后的快捷键，无效或冲突时返回错误
#[tauri::command]
pub fn set_launcher_shortcut(app: AppHandle, shortcut: String) -> Result<String, String> {
    shortcut_service::set_launcher_shortcut(&app, &shortcut)
}

/// 获取全部自定义插件快捷键
#[tauri::command]
pub fn get_plugin_shortcuts() -> Vec<PluginShortcut> {
    shortcut_service::get_plugin_shortcuts()
}

/// 更新指定插件命令的全局快捷键（空字符串表示清除）
///
/// # 参数
/// - `plugin_id`: 插件 ID
/// - `command_name`: 命令名称
/// - `shortcut`: 新快捷键，空字符串清除
///
/// # 返回值
/// 规范化后的快捷键，无效或冲突时返回错误
#[tauri::command]
pub fn set_plugin_shortcut(
    app: AppHandle,
    plugin_id: String,
    command_name: String,
    shortcut: String,
) -> Result<String, String> {
    shortcut_service::set_plugin_shortcut(&app, &plugin_id, &command_name, &shortcut)
}

/// 录制快捷键时挂起/恢复全局快捷键触发
///
/// # 参数
/// - `suspended`: true=挂起（录制中），false=恢复
#[tauri::command]
pub fn set_shortcuts_suspended(suspended: bool) {
    shortcut_service::set_shortcuts_suspended(suspended);
}