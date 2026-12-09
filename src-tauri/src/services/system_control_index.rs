// @author ixxxxoooo
//! 系统控制搜索索引同步 — 按 disabledCommands 过滤 mainHide 命令

use crate::error::AppResult;
use crate::services::plugin_manager::get_plugin_manager;
use crate::services::search_engine::get_search_engine;
use crate::storage::database;
use serde_json::Value;
use std::collections::HashSet;

const PLUGIN_ID: &str = "system-control";
/// 管理页 feature，始终保留在搜索索引中
const OPEN_CODE: &str = "open";

/// 从 plugin_data 读取已禁用命令 code 列表
pub fn load_disabled_commands() -> HashSet<String> {
    let raw: Option<String> = database::query_single(
        "SELECT value FROM plugin_data WHERE plugin_id = ?1 AND key = ?2",
        &[&PLUGIN_ID, &"data"],
        |row| row.get(0),
    )
    .ok()
    .flatten();

    let Some(raw) = raw else {
        return HashSet::new();
    };
    let Ok(v) = serde_json::from_str::<Value>(&raw) else {
        return HashSet::new();
    };
    let Some(arr) = v.get("disabledCommands").and_then(|x| x.as_array()) else {
        return HashSet::new();
    };

    arr.iter()
        .filter_map(|x| x.as_str().map(|s| s.trim().to_string()))
        .filter(|s| !s.is_empty())
        .collect()
}

/// 命令是否允许执行（未在禁用列表中）
pub fn is_command_enabled(code: &str) -> bool {
    if code == OPEN_CODE || code.is_empty() {
        return true;
    }
    !load_disabled_commands().contains(code)
}

/// 按禁用列表重建 system-control 搜索索引（保留 open）
pub fn sync_search_index() {
    let disabled = load_disabled_commands();

    let pm = get_plugin_manager();
    let pm = match pm.lock() {
        Ok(g) => g,
        Err(e) => {
            log::error!("[system-control] 插件管理器锁失败: {e}");
            return;
        }
    };

    let Some(plugin) = pm.get_plugin(PLUGIN_ID) else {
        log::debug!("[system-control] 插件未安装，跳过索引同步");
        return;
    };
    if !plugin.enabled {
        let engine = get_search_engine();
        if let Ok(mut engine) = engine.write() {
            engine.unregister_plugin(PLUGIN_ID);
        }
        return;
    }

    let mut manifest = plugin.manifest.clone();
    manifest
        .features
        .retain(|f| f.code == OPEN_CODE || !disabled.contains(&f.code));

    let engine = get_search_engine();
    match engine.write() {
        Ok(mut engine) => {
            engine.register_plugin(&manifest);
            log::info!(
                "[system-control] 搜索索引已同步，保留 {} 个 feature（禁用 {} 个）",
                manifest.features.len(),
                disabled.len()
            );
        }
        Err(e) => log::error!("[system-control] 搜索引擎锁失败: {e}"),
    }
}

/// 打开 macOS「自动化」隐私设置页
pub fn open_automation_settings() -> AppResult<()> {
    #[cfg(target_os = "macos")]
    {
        let urls = [
            "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation",
            "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Automation",
        ];
        for url in urls {
            let status = std::process::Command::new("open")
                .arg(url)
                .status()
                .map_err(|e| format!("打开系统设置失败: {e}"))?;
            if status.success() {
                return Ok(());
            }
        }
        Err("无法打开自动化设置页".into())
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err("仅 macOS 支持".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn open_code_always_enabled() {
        assert!(is_command_enabled("open"));
        assert!(is_command_enabled(""));
    }
}
