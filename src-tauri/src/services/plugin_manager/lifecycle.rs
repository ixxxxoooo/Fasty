// @author ygw
//! 插件生命周期管理 — 初始化、CRUD 与数据库持久化

use super::PluginManager;
use crate::models::{PluginInfo, PluginListItem, PluginManifest};
use crate::services::search_engine::get_search_engine;
use crate::storage::database;
use log::info;
use std::collections::HashMap;

impl PluginManager {
    /// 从数据库加载插件状态并合并内置插件清单
    ///
    /// # 参数
    /// - 无（使用全局数据库连接）
    ///
    /// # 返回值
    /// 无
    pub fn init(&mut self) {
        log::info!("开始初始化插件管理器");
        let scanned = Self::scan_all_plugins();
        let manifests = if scanned.is_empty() {
            log::warn!("未找到 manifest 文件，使用硬编码内置插件");
            Self::scan_builtin_plugins_fallback()
        } else {
            scanned
        };
        let db_states = Self::load_db_states();

        self.plugins = manifests
            .into_iter()
            .map(|manifest| {
                let (enabled, installed) = db_states
                    .get(&manifest.id)
                    .copied()
                    .unwrap_or((true, true));
                let builtin = Self::is_builtin(&manifest);

                PluginInfo {
                    manifest,
                    enabled,
                    installed,
                    builtin,
                }
            })
            .collect();

        // 确保 DB 中存在所有内置插件记录（单事务批量写入，提升启动性能）
        let _ = database::with_transaction(|tx| {
            for plugin in &self.plugins {
                let enabled_val: i64 = if plugin.enabled { 1 } else { 0 };
                let installed_val: i64 = if plugin.installed { 1 } else { 0 };
                tx.execute(
                    "INSERT INTO plugins (id, name, enabled, installed, updated_at)
                     VALUES (?1, ?2, ?3, ?4, CURRENT_TIMESTAMP)
                     ON CONFLICT(id) DO UPDATE SET
                       name = excluded.name,
                       enabled = excluded.enabled,
                       installed = excluded.installed,
                       updated_at = CURRENT_TIMESTAMP",
                    rusqlite::params![
                        &plugin.manifest.id,
                        &plugin.manifest.name,
                        enabled_val,
                        installed_val
                    ],
                )?;
            }
            Ok(())
        });

        info!("插件管理器初始化完成，共 {} 个插件", self.plugins.len());
    }

    /// 从数据库读取所有插件的启用/安装状态
    fn load_db_states() -> HashMap<String, (bool, bool)> {
        let rows = database::query(
            "SELECT id, enabled, installed FROM plugins",
            &[],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)? != 0,
                    row.get::<_, i64>(2)? != 0,
                ))
            },
        )
        .unwrap_or_default();

        rows.into_iter()
            .map(|(id, enabled, installed)| (id, (enabled, installed)))
            .collect()
    }

    /// 写入或更新插件记录到数据库
    fn upsert_plugin_record(id: &str, name: &str, enabled: bool, installed: bool) {
        let enabled_val: i64 = if enabled { 1 } else { 0 };
        let installed_val: i64 = if installed { 1 } else { 0 };
        let _ = database::execute(
            "INSERT INTO plugins (id, name, enabled, installed, updated_at)
             VALUES (?1, ?2, ?3, ?4, CURRENT_TIMESTAMP)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               enabled = excluded.enabled,
               installed = excluded.installed,
               updated_at = CURRENT_TIMESTAMP",
            &[&id, &name, &enabled_val, &installed_val],
        );
    }

    /// 获取所有插件列表
    ///
    /// # 返回值
    /// 当前所有插件信息（含运行时状态）
    pub fn get_plugin_list(&self) -> Vec<PluginInfo> {
        self.plugins.clone()
    }

    /// 获取精简插件列表（不含完整 manifest，供前端列表展示）
    pub fn get_plugin_list_lite(&self) -> Vec<PluginListItem> {
        self.plugins
            .iter()
            .map(|p| PluginListItem {
                id: p.manifest.id.clone(),
                name: p.manifest.name.clone(),
                icon: p.manifest.icon.clone(),
                version: p.manifest.version.clone(),
                enabled: p.enabled,
                installed: p.installed,
                is_builtin: p.builtin,
            })
            .collect()
    }

    /// 根据 ID 获取单个插件
    ///
    /// # 参数
    /// - `id`: 插件 ID
    ///
    /// # 返回值
    /// 匹配的插件信息，不存在则返回 None
    #[allow(dead_code)]
    pub fn get_plugin(&self, id: &str) -> Option<PluginInfo> {
        self.plugins.iter().find(|p| p.manifest.id == id).cloned()
    }

    /// 启用指定插件
    ///
    /// # 参数
    /// - `id`: 插件 ID
    ///
    /// # 返回值
    /// 成功 Ok(())，失败返回错误信息
    pub fn enable_plugin(&mut self, id: &str) -> Result<(), String> {
        log::info!("启用插件: {id}");
        let manifest = {
            let plugin = self
                .plugins
                .iter_mut()
                .find(|p| p.manifest.id == id)
                .ok_or_else(|| format!("插件不存在: {id}"))?;

            if !plugin.installed {
                return Err(format!("插件未安装: {id}"));
            }

            plugin.enabled = true;
            Self::upsert_plugin_record(id, &plugin.manifest.name, true, plugin.installed);
            plugin.manifest.clone()
        };

        let engine = get_search_engine();
        let mut engine = engine.write().map_err(|e| e.to_string())?;
        engine.register_plugin(&manifest);

        Ok(())
    }

    /// 禁用指定插件
    ///
    /// # 参数
    /// - `id`: 插件 ID
    ///
    /// # 返回值
    /// 成功 Ok(())，失败返回错误信息
    pub fn disable_plugin(&mut self, id: &str) -> Result<(), String> {
        log::info!("禁用插件: {id}");
        let plugin = self
            .plugins
            .iter_mut()
            .find(|p| p.manifest.id == id)
            .ok_or_else(|| format!("插件不存在: {id}"))?;

        plugin.enabled = false;
        Self::upsert_plugin_record(id, &plugin.manifest.name, false, plugin.installed);

        let engine = get_search_engine();
        let mut engine = engine.write().map_err(|e| e.to_string())?;
        engine.unregister_plugin(id);

        Ok(())
    }

    /// 卸载指定插件
    ///
    /// # 参数
    /// - `id`: 插件 ID
    ///
    /// # 返回值
    /// 成功 Ok(())，失败返回错误信息
    pub fn uninstall_plugin(&mut self, id: &str) -> Result<(), String> {
        log::info!("卸载插件: {id}");
        let plugin = self
            .plugins
            .iter_mut()
            .find(|p| p.manifest.id == id)
            .ok_or_else(|| format!("插件不存在: {id}"))?;

        if Self::is_builtin(&plugin.manifest) {
            plugin.enabled = false;
            plugin.installed = false;
            Self::upsert_plugin_record(id, &plugin.manifest.name, false, false);
        } else {
            let _ = database::execute("DELETE FROM plugins WHERE id = ?1", &[&id]);
            self.plugins.retain(|p| p.manifest.id != id);
        }

        let engine = get_search_engine();
        let mut engine = engine.write().map_err(|e| e.to_string())?;
        engine.unregister_plugin(id);

        let mgr = crate::services::background_worker::get_worker_manager();
        if let Ok(mut mgr) = mgr.lock() {
            mgr.remove_plugin_tasks(id);
        }

        Ok(())
    }

    /// 注册一个新安装的第三方插件
    ///
    /// # 参数
    /// - `manifest`: 插件 manifest
    ///
    /// # 返回值
    /// 成功 Ok(())，失败返回错误信息
    pub fn register_new_plugin(&mut self, manifest: PluginManifest) -> Result<(), String> {
        if self.plugins.iter().any(|p| p.manifest.id == manifest.id) {
            return Err(format!("插件 {} 已注册", manifest.id));
        }

        Self::upsert_plugin_record(&manifest.id, &manifest.name, true, true);

        let engine = get_search_engine();
        let mut engine = engine.write().map_err(|e| e.to_string())?;
        engine.register_plugin(&manifest);

        let builtin = Self::is_builtin(&manifest);
        self.plugins.push(PluginInfo {
            manifest,
            enabled: true,
            installed: true,
            builtin,
        });

        Ok(())
    }

    /// 重新安装指定插件
    ///
    /// # 参数
    /// - `id`: 插件 ID
    ///
    /// # 返回值
    /// 成功 Ok(())，失败返回错误信息
    pub fn reinstall_plugin(&mut self, id: &str) -> Result<(), String> {
        log::info!("重新安装插件: {id}");
        let manifest = {
            let plugin = self
                .plugins
                .iter_mut()
                .find(|p| p.manifest.id == id)
                .ok_or_else(|| format!("插件不存在: {id}"))?;

            plugin.installed = true;
            plugin.enabled = true;
            Self::upsert_plugin_record(id, &plugin.manifest.name, true, true);
            plugin.manifest.clone()
        };

        let engine = get_search_engine();
        let mut engine = engine.write().map_err(|e| e.to_string())?;
        engine.register_plugin(&manifest);

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::database::ensure_test_db;

    // 注意：测试共享同一个测试库，`enable/disable/uninstall` 会写回插件启用状态，
    // 而 `match_content` 会跳过「已禁用 / 未安装」的插件。所以这两个改状态的测试
    // 只能挑**没有内容匹配器**的插件（如 memo / word-counter），否则会与
    // `test_match_content_json` 等测试竞态，让它们偶发匹配到别的插件。

    #[test]
    fn test_match_content_json() {
        ensure_test_db();
        let mut pm = PluginManager::new();
        pm.init();

        assert_eq!(
            pm.match_content(r#"{"key": "value"}"#),
            Some("json-formatter".to_string())
        );
    }

    #[test]
    fn test_match_content_timestamp() {
        ensure_test_db();
        let mut pm = PluginManager::new();
        pm.init();

        let result = pm.match_content("1704067200");
        assert!(result.is_some());
        let id = result.unwrap();
        assert!(
            id == "timestamp-converter" || id == "calc-pad",
            "期望 timestamp-converter 或 calc-pad, 实际: {id}"
        );
    }

    #[test]
    fn test_enable_disable_plugin() {
        ensure_test_db();
        let mut pm = PluginManager::new();
        pm.init();

        pm.disable_plugin("memo").expect("禁用失败");
        let plugin = pm.get_plugin("memo").unwrap();
        assert!(!plugin.enabled);

        pm.enable_plugin("memo").expect("启用失败");
        let plugin = pm.get_plugin("memo").unwrap();
        assert!(plugin.enabled);
    }

    #[test]
    fn test_uninstall_reinstall_builtin() {
        ensure_test_db();
        let mut pm = PluginManager::new();
        pm.init();

        pm.uninstall_plugin("word-counter").expect("卸载失败");
        let plugin = pm.get_plugin("word-counter").unwrap();
        assert!(!plugin.installed);
        assert!(!plugin.enabled);

        pm.reinstall_plugin("word-counter").expect("重装失败");
        let plugin = pm.get_plugin("word-counter").unwrap();
        assert!(plugin.installed);
        assert!(plugin.enabled);
    }
}
