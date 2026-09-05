// @author ygw
//! 插件管理相关 Tauri 命令

use crate::models::PluginInfo;
use crate::services::plugin_manager::get_plugin_manager;

/// 获取所有插件列表
///
/// # 返回值
/// 插件信息列表
#[tauri::command]
pub fn get_plugins() -> Vec<PluginInfo> {
    let pm = get_plugin_manager();
    let pm = pm.lock().expect("插件管理器锁被污染");
    pm.get_plugin_list()
}

/// 启用指定插件
///
/// # 参数
/// - `id`: 插件 ID
///
/// # 返回值
/// 成功 Ok(())，失败返回错误信息
#[tauri::command]
pub fn enable_plugin(id: String) -> Result<(), String> {
    let pm = get_plugin_manager();
    let mut pm = pm.lock().map_err(|e| e.to_string())?;
    pm.enable_plugin(&id)
}

/// 禁用指定插件
///
/// # 参数
/// - `id`: 插件 ID
///
/// # 返回值
/// 成功 Ok(())，失败返回错误信息
#[tauri::command]
pub fn disable_plugin(id: String) -> Result<(), String> {
    let pm = get_plugin_manager();
    let mut pm = pm.lock().map_err(|e| e.to_string())?;
    pm.disable_plugin(&id)
}

/// 卸载指定插件
///
/// # 参数
/// - `id`: 插件 ID
///
/// # 返回值
/// 成功 Ok(())，失败返回错误信息
#[tauri::command]
pub fn uninstall_plugin(id: String) -> Result<(), String> {
    let pm = get_plugin_manager();
    let mut pm = pm.lock().map_err(|e| e.to_string())?;
    pm.uninstall_plugin(&id)
}

/// 重新安装指定插件
///
/// # 参数
/// - `id`: 插件 ID
///
/// # 返回值
/// 成功 Ok(())，失败返回错误信息
#[tauri::command]
pub fn reinstall_plugin(id: String) -> Result<(), String> {
    let pm = get_plugin_manager();
    let mut pm = pm.lock().map_err(|e| e.to_string())?;
    pm.reinstall_plugin(&id)
}

/// 根据文本内容匹配插件
///
/// # 参数
/// - `text`: 待匹配文本
///
/// # 返回值
/// 匹配的 plugin_id，无匹配则 None
#[tauri::command]
pub fn match_content(text: String) -> Option<String> {
    let pm = get_plugin_manager();
    let pm = pm.lock().expect("插件管理器锁被污染");
    pm.match_content(&text)
}
