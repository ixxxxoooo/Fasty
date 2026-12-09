// @author ixxxxoooo
//! 设置相关 Tauri 命令

use crate::error::{AppError, AppResult};
use crate::models::SettingItem;
use crate::services::permission_guard::require_permission;
use crate::services::settings_service;

/// 校验调用方对设置键的访问权限
///
/// 宿主（plugin_id 为空或 system）放行；插件需声明对应权限，且不得触碰敏感键
fn guard_setting_access(plugin_id: Option<&str>, key: &str, permission: &str) -> AppResult<()> {
    if key.trim().is_empty() {
        return Err(AppError::invalid("设置键不能为空"));
    }
    let is_host = plugin_id
        .map(str::trim)
        .map_or(true, |id| id.is_empty() || id == "system");
    if is_host {
        return Ok(());
    }
    if settings_service::is_sensitive_key(key) {
        log::warn!("插件 {plugin_id:?} 试图访问敏感设置键 {key}，已拒绝");
        return Err(AppError::denied(format!("权限拒绝：插件不能访问敏感设置 \"{key}\"")));
    }
    require_permission(plugin_id, permission)
}

/// 获取指定设置
///
/// @param plugin_id 调用方插件 ID；宿主调用不传
#[tauri::command]
pub fn get_setting(plugin_id: Option<String>, key: String) -> AppResult<Option<String>> {
    guard_setting_access(plugin_id.as_deref(), &key, "settings.read")?;
    Ok(settings_service::get_setting(&key))
}

/// 写入设置
///
/// @param plugin_id 调用方插件 ID；宿主调用不传
#[tauri::command]
pub fn set_setting(plugin_id: Option<String>, key: String, value: String) -> AppResult<()> {
    guard_setting_access(plugin_id.as_deref(), &key, "settings.write")?;
    settings_service::set_setting(&key, &value);
    Ok(())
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_host_can_access_sensitive_key() {
        assert!(guard_setting_access(None, "ai_api_key", "settings.read").is_ok());
        assert!(guard_setting_access(Some("system"), "ai_api_key", "settings.write").is_ok());
    }

    #[test]
    fn test_plugin_denied_sensitive_key() {
        assert!(guard_setting_access(Some("any-plugin"), "ai_api_key", "settings.read").is_err());
    }

    #[test]
    fn test_plugin_without_permission_denied() {
        assert!(guard_setting_access(Some("nonexistent-plugin-xyz"), "theme", "settings.read").is_err());
    }

    #[test]
    fn test_empty_key_rejected() {
        assert!(guard_setting_access(None, "  ", "settings.read").is_err());
    }
}
