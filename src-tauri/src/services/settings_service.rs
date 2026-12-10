// @author ixxxxoooo
//! 应用设置读写服务

use crate::models::SettingItem;
use crate::storage::database;

/// 默认设置项
const DEFAULT_SETTINGS: &[(&str, &str)] = &[
    ("theme", "system"),
    // 外观：设计方向（native/minimal/vivid）、插件图标风格（minimal/vivid/native）、动画档位（off/subtle/rich）
    ("design", "native"),
    ("icon_style", "minimal"),
    ("motion", "rich"),
    ("tray_style", "menu"),
    ("language", "zh-CN"),
    // 空 = 不强制切换输入源（Alfred Force Keyboard 同款）
    ("force_keyboard", ""),
    ("shortcut", "Option+Space"),
    ("result_count", "10"),
    ("compact_mode", "false"),
    ("clipboard_enabled", "true"),
    ("clipboard_limit", "50"),
    ("clipboard_retention", "count"),
    ("file_search_enabled", "false"),
    ("show_recent_usage", "false"),
    // ── 搜索框行为 ──
    ("auto_paste_search", "5000"),
    ("auto_clear_search", "180000"),
    // ── 超级面板 ──
    ("super_panel_enabled", "true"),
    ("super_panel_mouse_enabled", "false"),
    ("super_panel_mouse_threshold", "450"),
    ("super_panel_middle_click_enabled", "true"),
    ("super_panel_opacity", "85"),
    ("super_panel_blur", "28"),
    ("super_panel_show_recents", "true"),
    ("super_panel_show_clipboard", "true"),
    ("super_panel_quick_tools", "[\"screenshot\",\"clipboard-history\",\"translator\",\"ai-chat\",\"memo\",\"calc-pad\",\"system-info\",\"json-formatter\"]"),
    // ── AI 配置 ──
    // ── 应用更新：发现新版本后自动下载 ──
    ("auto_update", "true"),
    ("ai_enabled", "false"),
    ("ai_provider", "openai"),
    ("ai_api_key", ""),
    ("ai_base_url", ""),
    ("ai_model", ""),
    ("ai_max_tokens", "8192"),
    ("ai_temperature", "0.7"),
    ("ai_image_model", ""),
];

/// 判断设置键是否敏感（API 密钥、口令等）；敏感键只允许宿主读写，插件一律拒绝
pub fn is_sensitive_key(key: &str) -> bool {
    let lower = key.to_lowercase();
    ["_api_key", "_secret", "_password", "_token"]
        .iter()
        .any(|suffix| lower.ends_with(suffix))
        || lower == "api_key"
}

/// 获取指定设置值
pub fn get_setting(key: &str) -> Option<String> {
    if let Ok(Some(value)) = database::query_single(
        "SELECT value FROM settings WHERE key = ?1",
        &[&key],
        |row| row.get(0),
    ) {
        return Some(value);
    }

    DEFAULT_SETTINGS
        .iter()
        .find(|(k, _)| *k == key)
        .map(|(_, v)| v.to_string())
}

/// 写入设置值
pub fn set_setting(key: &str, value: &str) {
    let _ = database::execute(
        "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?1, ?2, CURRENT_TIMESTAMP)",
        &[&key, &value],
    );
}

/// 获取全部设置
pub fn get_all_settings() -> Vec<SettingItem> {
    let mut settings = database::query(
        "SELECT key, value, updated_at FROM settings ORDER BY key",
        &[],
        |row| {
            Ok(SettingItem {
                key: row.get(0)?,
                value: row.get(1)?,
                updated_at: row.get(2)?,
            })
        },
    )
    .unwrap_or_default();

    // 补充缺失的默认值
    for (key, value) in DEFAULT_SETTINGS {
        if !settings.iter().any(|s| s.key == *key) {
            settings.push(SettingItem {
                key: key.to_string(),
                value: value.to_string(),
                updated_at: String::new(),
            });
        }
    }

    settings.sort_by(|a, b| a.key.cmp(&b.key));
    settings
}

/// 查询所有标记为自启动的插件 ID（plugin_rt:{id}:auto_start = true）
pub fn get_auto_start_plugin_ids() -> Vec<String> {
    let prefix = "plugin_rt:";
    let suffix = ":auto_start";

    database::query(
        "SELECT key FROM settings WHERE key LIKE ?1 AND value = 'true'",
        &[&format!("{}%{}", prefix, suffix)],
        |row| row.get::<_, String>(0),
    )
    .unwrap_or_default()
    .into_iter()
    .filter_map(|key| {
        // 从 "plugin_rt:{id}:auto_start" 中提取 plugin_id
        let stripped = key.strip_prefix(prefix)?;
        let id = stripped.strip_suffix(suffix)?;
        if id.is_empty() {
            None
        } else {
            Some(id.to_string())
        }
    })
    .collect()
}

/// 重置指定设置为默认值
#[cfg(test)]
pub fn reset_setting(key: &str) {
    if let Some((_, default_value)) = DEFAULT_SETTINGS.iter().find(|(k, _)| *k == key) {
        set_setting(key, default_value);
    } else {
        let _ = database::execute("DELETE FROM settings WHERE key = ?1", &[&key]);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::database::ensure_test_db;

    fn setup() {
        ensure_test_db();
    }

    #[test]
    fn test_default_values() {
        setup();
        // 重置可能被其他测试修改的设置
        reset_setting("theme");
        assert_eq!(get_setting("theme"), Some("system".to_string()));
        assert_eq!(get_setting("language"), Some("zh-CN".to_string()));
        assert_eq!(get_setting("shortcut"), Some("Option+Space".to_string()));
        assert_eq!(get_setting("result_count"), Some("10".to_string()));
        assert_eq!(
            get_setting("file_search_enabled"),
            Some("false".to_string())
        );
    }

    #[test]
    fn test_set_and_get() {
        setup();
        set_setting("test_custom_key", "custom_value");
        assert_eq!(
            get_setting("test_custom_key"),
            Some("custom_value".to_string())
        );
    }

    #[test]
    fn test_get_all_settings() {
        setup();
        set_setting("theme", "light");
        let settings = get_all_settings();
        assert!(settings
            .iter()
            .any(|s| s.key == "theme" && s.value == "light"));
    }

    #[test]
    fn test_sensitive_key_detection() {
        assert!(is_sensitive_key("ai_api_key"));
        assert!(is_sensitive_key("AI_API_KEY"));
        assert!(is_sensitive_key("custom_secret"));
        assert!(!is_sensitive_key("ai_max_tokens"));
        assert!(!is_sensitive_key("theme"));
    }

    #[test]
    fn test_reset_setting() {
        setup();
        set_setting("theme", "dark");
        reset_setting("theme");
        assert_eq!(get_setting("theme"), Some("system".to_string()));
    }
}
