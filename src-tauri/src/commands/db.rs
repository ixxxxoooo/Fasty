// @author ixxxxoooo
//! 插件数据存储 API — 每个插件拥有独立的键值对存储空间

use crate::storage::database;
use serde::{Deserialize, Serialize};

/// 插件数据条目
#[derive(Debug, Serialize, Deserialize)]
pub struct PluginDataItem {
    pub key: String,
    pub value: String,
    pub updated_at: String,
}

/// 存储键值对（插件隔离）
///
/// @param plugin_id 插件 ID
/// @param key 键
/// @param value 值（JSON 字符串）
#[tauri::command]
pub fn db_put(plugin_id: String, key: String, value: String) -> Result<(), String> {
    database::execute(
        "INSERT OR REPLACE INTO plugin_data (plugin_id, key, value, updated_at)
         VALUES (?1, ?2, ?3, datetime('now'))",
        &[&plugin_id, &key, &value],
    )
    .map_err(|e| format!("存储失败: {e}"))?;
    Ok(())
}

/// 读取键值对
///
/// @param plugin_id 插件 ID
/// @param key 键
/// @returns 值（JSON 字符串），不存在返回 None
#[tauri::command]
pub fn db_get(plugin_id: String, key: String) -> Option<String> {
    database::query_single(
        "SELECT value FROM plugin_data WHERE plugin_id = ?1 AND key = ?2",
        &[&plugin_id, &key],
        |row| row.get(0),
    )
    .ok()
    .flatten()
}

/// 删除键值对
///
/// @param plugin_id 插件 ID
/// @param key 键
#[tauri::command]
pub fn db_remove(plugin_id: String, key: String) -> Result<(), String> {
    database::execute(
        "DELETE FROM plugin_data WHERE plugin_id = ?1 AND key = ?2",
        &[&plugin_id, &key],
    )
    .map_err(|e| format!("删除失败: {e}"))?;
    Ok(())
}

/// 列出插件的所有键（支持前缀筛选）
///
/// @param plugin_id 插件 ID
/// @param prefix 可选键前缀
/// @returns 键值对列表
#[tauri::command]
pub fn db_list(plugin_id: String, prefix: Option<String>) -> Vec<PluginDataItem> {
    match prefix {
        Some(pfx) => {
            let pattern = format!("{}%", pfx);
            database::query(
                "SELECT key, value, updated_at FROM plugin_data
                 WHERE plugin_id = ?1 AND key LIKE ?2
                 ORDER BY key",
                &[&plugin_id, &pattern],
                |row| {
                    Ok(PluginDataItem {
                        key: row.get(0)?,
                        value: row.get(1)?,
                        updated_at: row.get(2)?,
                    })
                },
            )
            .unwrap_or_default()
        }
        None => database::query(
            "SELECT key, value, updated_at FROM plugin_data
             WHERE plugin_id = ?1
             ORDER BY key",
            &[&plugin_id],
            |row| {
                Ok(PluginDataItem {
                    key: row.get(0)?,
                    value: row.get(1)?,
                    updated_at: row.get(2)?,
                })
            },
        )
        .unwrap_or_default(),
    }
}

/// 清空插件所有数据
///
/// @param plugin_id 插件 ID
#[tauri::command]
pub fn db_clear(plugin_id: String) -> Result<(), String> {
    database::execute(
        "DELETE FROM plugin_data WHERE plugin_id = ?1",
        &[&plugin_id],
    )
    .map_err(|e| format!("清空失败: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() {
        database::ensure_test_db();
        // 清理测试数据
        let _ = database::execute("DELETE FROM plugin_data WHERE plugin_id = 'test-plugin'", &[]);
    }

    #[test]
    fn test_db_put_and_get() {
        setup();
        db_put(
            "test-plugin".to_string(),
            "key1".to_string(),
            r#"{"name":"test"}"#.to_string(),
        )
        .expect("存储失败");

        let value = db_get("test-plugin".to_string(), "key1".to_string());
        assert_eq!(value.as_deref(), Some(r#"{"name":"test"}"#));
    }

    #[test]
    fn test_db_put_overwrite() {
        setup();
        db_put("test-plugin".to_string(), "overwrite".to_string(), "v1".to_string()).unwrap();
        db_put("test-plugin".to_string(), "overwrite".to_string(), "v2".to_string()).unwrap();
        let value = db_get("test-plugin".to_string(), "overwrite".to_string());
        assert_eq!(value.as_deref(), Some("v2"));
    }

    #[test]
    fn test_db_get_nonexistent() {
        setup();
        let value = db_get("test-plugin".to_string(), "nonexistent_key_xyz".to_string());
        assert!(value.is_none());
    }

    #[test]
    fn test_db_remove() {
        setup();
        db_put("test-plugin".to_string(), "remove-me".to_string(), "val".to_string()).unwrap();
        db_remove("test-plugin".to_string(), "remove-me".to_string()).unwrap();
        let value = db_get("test-plugin".to_string(), "remove-me".to_string());
        assert!(value.is_none());
    }

    #[test]
    fn test_db_list() {
        setup();
        db_put("test-plugin".to_string(), "prefix:a".to_string(), "1".to_string()).unwrap();
        db_put("test-plugin".to_string(), "prefix:b".to_string(), "2".to_string()).unwrap();
        db_put("test-plugin".to_string(), "other".to_string(), "3".to_string()).unwrap();

        let all = db_list("test-plugin".to_string(), None);
        assert!(all.len() >= 3);

        let prefixed = db_list("test-plugin".to_string(), Some("prefix:".to_string()));
        assert_eq!(prefixed.len(), 2);
    }

    #[test]
    fn test_db_clear() {
        setup();
        db_put("test-plugin".to_string(), "c1".to_string(), "v1".to_string()).unwrap();
        db_put("test-plugin".to_string(), "c2".to_string(), "v2".to_string()).unwrap();
        db_clear("test-plugin".to_string()).unwrap();
        let items = db_list("test-plugin".to_string(), None);
        assert!(items.is_empty());
    }

    #[test]
    fn test_db_isolation() {
        setup();
        let _ = database::execute("DELETE FROM plugin_data WHERE plugin_id = 'plugin-b'", &[]);
        db_put("test-plugin".to_string(), "shared-key".to_string(), "val-a".to_string()).unwrap();
        db_put("plugin-b".to_string(), "shared-key".to_string(), "val-b".to_string()).unwrap();

        let a = db_get("test-plugin".to_string(), "shared-key".to_string());
        let b = db_get("plugin-b".to_string(), "shared-key".to_string());
        assert_eq!(a.as_deref(), Some("val-a"));
        assert_eq!(b.as_deref(), Some("val-b"));

        // 清理 plugin-b
        let _ = database::execute("DELETE FROM plugin_data WHERE plugin_id = 'plugin-b'", &[]);
    }
}
