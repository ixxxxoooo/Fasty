// @author ixxxxoooo
//! 插件数据存储 API — 每个插件拥有独立的键值对存储空间
//!
//! 安全约束：插件只能访问自己的 namespace。caller_plugin_id 与
//! 目标 plugin_id 不匹配时拒绝操作（系统调用除外）。

use crate::storage::database;
use serde::{Deserialize, Serialize};

/// 插件数据条目
#[derive(Debug, Serialize, Deserialize)]
pub struct PluginDataItem {
    pub key: String,
    pub value: String,
    pub updated_at: String,
}

/// 校验调用方只能访问自己的 namespace（系统调用放行）
fn verify_caller(caller_plugin_id: Option<&str>, target_plugin_id: &str) -> Result<(), String> {
    let caller = caller_plugin_id
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "system");
    match caller {
        None => Ok(()), // 系统调用放行
        Some(id) if id == target_plugin_id => Ok(()),
        Some(id) => Err(format!(
            "权限拒绝：插件 \"{id}\" 不能访问插件 \"{target_plugin_id}\" 的数据"
        )),
    }
}

/// 存储键值对（插件隔离）
///
/// @param caller_plugin_id 调用方插件 ID（由前端注入）
/// @param plugin_id 目标插件 ID
/// @param key 键
/// @param value 值（JSON 字符串）
#[tauri::command]
pub fn db_put(caller_plugin_id: Option<String>, plugin_id: String, key: String, value: String) -> Result<(), String> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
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
/// @param caller_plugin_id 调用方插件 ID（由前端注入）
/// @param plugin_id 目标插件 ID
/// @param key 键
/// @returns 值（JSON 字符串），不存在返回 None
#[tauri::command]
pub fn db_get(caller_plugin_id: Option<String>, plugin_id: String, key: String) -> Result<Option<String>, String> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    Ok(
    database::query_single(
        "SELECT value FROM plugin_data WHERE plugin_id = ?1 AND key = ?2",
        &[&plugin_id, &key],
        |row| row.get(0),
    )
    .ok()
    .flatten()
    )
}

/// 删除键值对
///
/// @param caller_plugin_id 调用方插件 ID（由前端注入）
/// @param plugin_id 目标插件 ID
/// @param key 键
#[tauri::command]
pub fn db_remove(caller_plugin_id: Option<String>, plugin_id: String, key: String) -> Result<(), String> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    database::execute(
        "DELETE FROM plugin_data WHERE plugin_id = ?1 AND key = ?2",
        &[&plugin_id, &key],
    )
    .map_err(|e| format!("删除失败: {e}"))?;
    Ok(())
}

/// 列出插件的所有键（支持前缀筛选）
///
/// @param caller_plugin_id 调用方插件 ID（由前端注入）
/// @param plugin_id 目标插件 ID
/// @param prefix 可选键前缀
/// @returns 键值对列表
#[tauri::command]
pub fn db_list(caller_plugin_id: Option<String>, plugin_id: String, prefix: Option<String>) -> Result<Vec<PluginDataItem>, String> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    Ok(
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
    )
}

/// 清空插件所有数据
///
/// @param caller_plugin_id 调用方插件 ID（由前端注入）
/// @param plugin_id 目标插件 ID
#[tauri::command]
pub fn db_clear(caller_plugin_id: Option<String>, plugin_id: String) -> Result<(), String> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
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

    /// 系统调用者（None = 放行）
    const SYS: Option<String> = None;

    fn setup() {
        database::ensure_test_db();
        let _ = database::execute("DELETE FROM plugin_data WHERE plugin_id = 'test-plugin'", &[]);
    }

    #[test]
    fn test_db_put_and_get() {
        setup();
        db_put(SYS, "test-plugin".into(), "key1".into(), r#"{"name":"test"}"#.into()).unwrap();
        let value = db_get(SYS, "test-plugin".into(), "key1".into()).unwrap();
        assert_eq!(value.as_deref(), Some(r#"{"name":"test"}"#));
    }

    #[test]
    fn test_db_put_overwrite() {
        setup();
        db_put(SYS, "test-plugin".into(), "overwrite".into(), "v1".into()).unwrap();
        db_put(SYS, "test-plugin".into(), "overwrite".into(), "v2".into()).unwrap();
        let value = db_get(SYS, "test-plugin".into(), "overwrite".into()).unwrap();
        assert_eq!(value.as_deref(), Some("v2"));
    }

    #[test]
    fn test_db_get_nonexistent() {
        setup();
        let value = db_get(SYS, "test-plugin".into(), "nonexistent_key_xyz".into()).unwrap();
        assert!(value.is_none());
    }

    #[test]
    fn test_db_remove() {
        setup();
        db_put(SYS, "test-plugin".into(), "remove-me".into(), "val".into()).unwrap();
        db_remove(SYS, "test-plugin".into(), "remove-me".into()).unwrap();
        let value = db_get(SYS, "test-plugin".into(), "remove-me".into()).unwrap();
        assert!(value.is_none());
    }

    #[test]
    fn test_db_list() {
        setup();
        db_put(SYS, "test-plugin".into(), "prefix:a".into(), "1".into()).unwrap();
        db_put(SYS, "test-plugin".into(), "prefix:b".into(), "2".into()).unwrap();
        db_put(SYS, "test-plugin".into(), "other".into(), "3".into()).unwrap();

        let all = db_list(SYS, "test-plugin".into(), None).unwrap();
        assert!(all.len() >= 3);

        let prefixed = db_list(SYS, "test-plugin".into(), Some("prefix:".into())).unwrap();
        assert_eq!(prefixed.len(), 2);
    }

    #[test]
    fn test_db_clear() {
        setup();
        db_put(SYS, "test-plugin".into(), "c1".into(), "v1".into()).unwrap();
        db_put(SYS, "test-plugin".into(), "c2".into(), "v2".into()).unwrap();
        db_clear(SYS, "test-plugin".into()).unwrap();
        let items = db_list(SYS, "test-plugin".into(), None).unwrap();
        assert!(items.is_empty());
    }

    #[test]
    fn test_db_isolation() {
        setup();
        let _ = database::execute("DELETE FROM plugin_data WHERE plugin_id = 'plugin-b'", &[]);
        db_put(SYS, "test-plugin".into(), "shared-key".into(), "val-a".into()).unwrap();
        db_put(SYS, "plugin-b".into(), "shared-key".into(), "val-b".into()).unwrap();

        let a = db_get(SYS, "test-plugin".into(), "shared-key".into()).unwrap();
        let b = db_get(SYS, "plugin-b".into(), "shared-key".into()).unwrap();
        assert_eq!(a.as_deref(), Some("val-a"));
        assert_eq!(b.as_deref(), Some("val-b"));

        let _ = database::execute("DELETE FROM plugin_data WHERE plugin_id = 'plugin-b'", &[]);
    }

    #[test]
    fn test_db_caller_isolation() {
        setup();
        // 插件 A 写自己的数据 → OK
        db_put(Some("test-plugin".into()), "test-plugin".into(), "k".into(), "v".into()).unwrap();
        // 插件 A 读自己的数据 → OK
        let v = db_get(Some("test-plugin".into()), "test-plugin".into(), "k".into()).unwrap();
        assert_eq!(v.as_deref(), Some("v"));
        // 插件 A 尝试读插件 B 的数据 → 拒绝
        let err = db_get(Some("test-plugin".into()), "plugin-b".into(), "k".into());
        assert!(err.is_err());
    }
}
