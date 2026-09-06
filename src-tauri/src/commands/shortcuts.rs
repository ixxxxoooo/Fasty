// @author ixxxxoooo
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

/// 查询全局快捷键是否处于挂起状态（录制快捷键时使用）
#[tauri::command]
pub fn is_shortcuts_suspended() -> bool {
    shortcut_service::is_shortcuts_suspended()
}

/// 获取超级面板的全局快捷键
#[tauri::command]
pub fn get_super_panel_shortcut() -> String {
    shortcut_service::get_super_panel_shortcut()
}

/// 更新超级面板的全局快捷键
///
/// # 参数
/// - `shortcut`: 新快捷键，空字符串表示禁用
///
/// # 返回值
/// 规范化后的快捷键
#[tauri::command]
pub fn set_super_panel_shortcut(app: AppHandle, shortcut: String) -> Result<String, String> {
    shortcut_service::set_super_panel_shortcut(&app, &shortcut)
}

// ─────────────────────── 插件级全局快捷键（运行时注册） ───────────────────────

/// 注册插件级全局快捷键
///
/// 插件可在运行时动态注册全局快捷键，按下时通过 Tauri 事件
/// `plugin-shortcut-triggered` 通知前端。
///
/// @param plugin_id 插件 ID
/// @param shortcut 快捷键字符串（如 "CommandOrControl+Shift+K"）
/// @param callback_id 回调标识（前端用于区分不同快捷键）
#[tauri::command]
pub fn register_plugin_global_shortcut(
    app: AppHandle,
    plugin_id: String,
    shortcut: String,
    callback_id: String,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    use tauri::Emitter;

    let hotkey: tauri_plugin_global_shortcut::Shortcut = shortcut
        .parse()
        .map_err(|e| format!("无效的快捷键: {e}"))?;

    let pid = plugin_id.clone();
    let cid = callback_id.clone();
    let app2 = app.clone();

    app.global_shortcut()
        .on_shortcut(hotkey, move |_app, _shortcut, event| {
            if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                let _ = app2.emit("plugin-shortcut-triggered", serde_json::json!({
                    "pluginId": pid,
                    "callbackId": cid,
                }));
            }
        })
        .map_err(|e| format!("注册全局快捷键失败: {e}"))?;

    log::info!("插件 {} 注册全局快捷键: {}", plugin_id, shortcut);
    Ok(())
}

/// 注销插件级全局快捷键
#[tauri::command]
pub fn unregister_plugin_global_shortcut(
    app: AppHandle,
    shortcut: String,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;

    let hotkey: tauri_plugin_global_shortcut::Shortcut = shortcut
        .parse()
        .map_err(|e| format!("无效的快捷键: {e}"))?;

    app.global_shortcut()
        .unregister(hotkey)
        .map_err(|e| format!("注销全局快捷键失败: {e}"))?;

    log::info!("注销全局快捷键: {}", shortcut);
    Ok(())
}