// @author ixxxxoooo
//! 插件数据存储 API — 每个插件拥有独立的键值对存储空间
//!
//! 安全约束：插件只能访问自己的 namespace。caller_plugin_id 与
//! 目标 plugin_id 不匹配时拒绝操作（系统调用除外）。

use crate::error::{AppError, AppResult};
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
fn verify_caller(caller_plugin_id: Option<&str>, target_plugin_id: &str) -> AppResult<()> {
    let caller = caller_plugin_id
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "system");
    match caller {
        None => Ok(()), // 系统调用放行
        Some(id) if id == target_plugin_id => Ok(()),
        Some(id) => Err(AppError::denied(format!(
            "权限拒绝：插件 \"{id}\" 不能访问插件 \"{target_plugin_id}\" 的数据"
        ))),
    }
}

fn db_put_blocking(plugin_id: &str, key: &str, value: &str) -> AppResult<()> {
    database::execute(
        "INSERT OR REPLACE INTO plugin_data (plugin_id, key, value, updated_at)
         VALUES (?1, ?2, ?3, datetime('now'))",
        &[&plugin_id, &key, &value],
    )
    .map_err(|e| AppError::from(e).context("存储失败"))?;
    Ok(())
}

fn db_get_blocking(plugin_id: &str, key: &str) -> AppResult<Option<String>> {
    Ok(database::query_single(
        "SELECT value FROM plugin_data WHERE plugin_id = ?1 AND key = ?2",
        &[&plugin_id, &key],
        |row| row.get(0),
    )?)
}

fn db_remove_blocking(plugin_id: &str, key: &str) -> AppResult<()> {
    database::execute(
        "DELETE FROM plugin_data WHERE plugin_id = ?1 AND key = ?2",
        &[&plugin_id, &key],
    )
    .map_err(|e| AppError::from(e).context("删除失败"))?;
    Ok(())
}

/// 转义 LIKE 通配符，使前缀按字面量匹配
fn escape_like(prefix: &str) -> String {
    prefix
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

fn db_list_blocking(plugin_id: &str, prefix: Option<String>) -> AppResult<Vec<PluginDataItem>> {
    let map_row = |row: &rusqlite::Row<'_>| {
        Ok(PluginDataItem {
            key: row.get(0)?,
            value: row.get(1)?,
            updated_at: row.get(2)?,
        })
    };
    let items = match prefix {
        Some(pfx) => {
            let pattern = format!("{}%", escape_like(&pfx));
            database::query(
                "SELECT key, value, updated_at FROM plugin_data
                 WHERE plugin_id = ?1 AND key LIKE ?2 ESCAPE '\\'
                 ORDER BY key",
                &[&plugin_id, &pattern],
                map_row,
            )?
        }
        None => database::query(
            "SELECT key, value, updated_at FROM plugin_data
             WHERE plugin_id = ?1
             ORDER BY key",
            &[&plugin_id],
            map_row,
        )?,
    };
    Ok(items)
}

fn db_clear_blocking(plugin_id: &str) -> AppResult<()> {
    database::execute(
        "DELETE FROM plugin_data WHERE plugin_id = ?1",
        &[&plugin_id],
    )
    .map_err(|e| AppError::from(e).context("清空失败"))?;
    Ok(())
}

/// 存储键值对（同步内部 API，供 Rust 模块与单元测试直接调用）
pub(crate) fn db_put_sync(
    caller_plugin_id: Option<String>,
    plugin_id: String,
    key: String,
    value: String,
) -> AppResult<()> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    db_put_blocking(&plugin_id, &key, &value)
}

/// 读取键值对（同步内部 API）
pub(crate) fn db_get_sync(
    caller_plugin_id: Option<String>,
    plugin_id: String,
    key: String,
) -> AppResult<Option<String>> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    db_get_blocking(&plugin_id, &key)
}

/// 删除键值对（同步内部 API）
pub(crate) fn db_remove_sync(
    caller_plugin_id: Option<String>,
    plugin_id: String,
    key: String,
) -> AppResult<()> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    db_remove_blocking(&plugin_id, &key)
}

/// 列出插件的所有键（同步内部 API）
pub(crate) fn db_list_sync(
    caller_plugin_id: Option<String>,
    plugin_id: String,
    prefix: Option<String>,
) -> AppResult<Vec<PluginDataItem>> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    db_list_blocking(&plugin_id, prefix)
}

/// 清空插件所有数据（同步内部 API，仅测试使用）
#[cfg(test)]
pub(crate) fn db_clear_sync(caller_plugin_id: Option<String>, plugin_id: String) -> AppResult<()> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    db_clear_blocking(&plugin_id)
}

/// 存储键值对（插件隔离）
///
/// @param caller_plugin_id 调用方插件 ID（由前端注入）
/// @param plugin_id 目标插件 ID
/// @param key 键
/// @param value 值（JSON 字符串）
#[tauri::command]
pub async fn db_put(
    caller_plugin_id: Option<String>,
    plugin_id: String,
    key: String,
    value: String,
) -> AppResult<()> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    tokio::task::spawn_blocking(move || db_put_blocking(&plugin_id, &key, &value))
        .await
        .map_err(AppError::from)?
}

/// 读取键值对
///
/// @param caller_plugin_id 调用方插件 ID（由前端注入）
/// @param plugin_id 目标插件 ID
/// @param key 键
/// @returns 值（JSON 字符串），不存在返回 None
#[tauri::command]
pub async fn db_get(
    caller_plugin_id: Option<String>,
    plugin_id: String,
    key: String,
) -> AppResult<Option<String>> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    tokio::task::spawn_blocking(move || db_get_blocking(&plugin_id, &key))
        .await
        .map_err(AppError::from)?
}

/// 删除键值对
///
/// @param caller_plugin_id 调用方插件 ID（由前端注入）
/// @param plugin_id 目标插件 ID
/// @param key 键
#[tauri::command]
pub async fn db_remove(
    caller_plugin_id: Option<String>,
    plugin_id: String,
    key: String,
) -> AppResult<()> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    tokio::task::spawn_blocking(move || db_remove_blocking(&plugin_id, &key))
        .await
        .map_err(AppError::from)?
}

/// 列出插件的所有键（支持前缀筛选）
///
/// @param caller_plugin_id 调用方插件 ID（由前端注入）
/// @param plugin_id 目标插件 ID
/// @param prefix 可选键前缀
/// @returns 键值对列表
#[tauri::command]
pub async fn db_list(
    caller_plugin_id: Option<String>,
    plugin_id: String,
    prefix: Option<String>,
) -> AppResult<Vec<PluginDataItem>> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    tokio::task::spawn_blocking(move || db_list_blocking(&plugin_id, prefix))
        .await
        .map_err(AppError::from)?
}

/// 清空插件所有数据
///
/// @param caller_plugin_id 调用方插件 ID（由前端注入）
/// @param plugin_id 目标插件 ID
#[tauri::command]
pub async fn db_clear(caller_plugin_id: Option<String>, plugin_id: String) -> AppResult<()> {
    verify_caller(caller_plugin_id.as_deref(), &plugin_id)?;
    tokio::task::spawn_blocking(move || db_clear_blocking(&plugin_id))
        .await
        .map_err(AppError::from)?
}

#[cfg(test)]
mod tests {
    use super::{
        db_clear_sync as db_clear, db_get_sync as db_get, db_list_sync as db_list,
        db_put_sync as db_put, db_remove_sync as db_remove,
    };
    use crate::storage::database;
    use std::sync::Mutex;

    /// 系统调用者（None = 放行）
    const SYS: Option<String> = None;

    /// 串行化所有 DB 测试，避免并发竞态（共享测试数据库 + 同一 plugin_id）
    static TEST_MUTEX: Mutex<()> = Mutex::new(());

    fn setup() -> std::sync::MutexGuard<'static, ()> {
        let guard = TEST_MUTEX.lock().unwrap_or_else(|e| e.into_inner());
        database::ensure_test_db();
        let _ = database::execute(
            "DELETE FROM plugin_data WHERE plugin_id = 'test-plugin'",
            &[],
        );
        guard
    }

    #[test]
    fn test_db_put_and_get() {
        let _g = setup();
        db_put(
            SYS,
            "test-plugin".into(),
            "key1".into(),
            r#"{"name":"test"}"#.into(),
        )
        .unwrap();
        let value = db_get(SYS, "test-plugin".into(), "key1".into()).unwrap();
        assert_eq!(value.as_deref(), Some(r#"{"name":"test"}"#));
    }

    #[test]
    fn test_db_put_overwrite() {
        let _g = setup();
        db_put(SYS, "test-plugin".into(), "overwrite".into(), "v1".into()).unwrap();
        db_put(SYS, "test-plugin".into(), "overwrite".into(), "v2".into()).unwrap();
        let value = db_get(SYS, "test-plugin".into(), "overwrite".into()).unwrap();
        assert_eq!(value.as_deref(), Some("v2"));
    }

    #[test]
    fn test_db_get_nonexistent() {
        let _g = setup();
        let value = db_get(SYS, "test-plugin".into(), "nonexistent_key_xyz".into()).unwrap();
        assert!(value.is_none());
    }

    #[test]
    fn test_db_remove() {
        let _g = setup();
        db_put(SYS, "test-plugin".into(), "remove-me".into(), "val".into()).unwrap();
        db_remove(SYS, "test-plugin".into(), "remove-me".into()).unwrap();
        let value = db_get(SYS, "test-plugin".into(), "remove-me".into()).unwrap();
        assert!(value.is_none());
    }

    #[test]
    fn test_db_list() {
        let _g = setup();
        db_put(SYS, "test-plugin".into(), "prefix:a".into(), "1".into()).unwrap();
        db_put(SYS, "test-plugin".into(), "prefix:b".into(), "2".into()).unwrap();
        db_put(SYS, "test-plugin".into(), "other".into(), "3".into()).unwrap();

        let all = db_list(SYS, "test-plugin".into(), None).unwrap();
        assert!(all.len() >= 3);

        let prefixed = db_list(SYS, "test-plugin".into(), Some("prefix:".into())).unwrap();
        assert_eq!(prefixed.len(), 2);
    }

    #[test]
    fn test_db_list_prefix_wildcards_are_literal() {
        let _g = setup();
        db_put(SYS, "test-plugin".into(), "a_b".into(), "1".into()).unwrap();
        db_put(SYS, "test-plugin".into(), "axb".into(), "2".into()).unwrap();
        // `_` 应按字面量匹配，而不是单字符通配
        let items = db_list(SYS, "test-plugin".into(), Some("a_".into())).unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].key, "a_b");
    }

    #[test]
    fn test_db_clear() {
        let _g = setup();
        db_put(SYS, "test-plugin".into(), "c1".into(), "v1".into()).unwrap();
        db_put(SYS, "test-plugin".into(), "c2".into(), "v2".into()).unwrap();
        db_clear(SYS, "test-plugin".into()).unwrap();
        let items = db_list(SYS, "test-plugin".into(), None).unwrap();
        assert!(items.is_empty());
    }

    #[test]
    fn test_db_isolation() {
        let _g = setup();
        let _ = database::execute("DELETE FROM plugin_data WHERE plugin_id = 'plugin-b'", &[]);
        db_put(
            SYS,
            "test-plugin".into(),
            "shared-key".into(),
            "val-a".into(),
        )
        .unwrap();
        db_put(SYS, "plugin-b".into(), "shared-key".into(), "val-b".into()).unwrap();

        let a = db_get(SYS, "test-plugin".into(), "shared-key".into()).unwrap();
        let b = db_get(SYS, "plugin-b".into(), "shared-key".into()).unwrap();
        assert_eq!(a.as_deref(), Some("val-a"));
        assert_eq!(b.as_deref(), Some("val-b"));

        let _ = database::execute("DELETE FROM plugin_data WHERE plugin_id = 'plugin-b'", &[]);
    }

    #[test]
    fn test_db_caller_isolation() {
        let _g = setup();
        // 插件 A 写自己的数据 → OK
        db_put(
            Some("test-plugin".into()),
            "test-plugin".into(),
            "k".into(),
            "v".into(),
        )
        .unwrap();
        // 插件 A 读自己的数据 → OK
        let v = db_get(Some("test-plugin".into()), "test-plugin".into(), "k".into()).unwrap();
        assert_eq!(v.as_deref(), Some("v"));
        // 插件 A 尝试读插件 B 的数据 → 拒绝
        let err = db_get(Some("test-plugin".into()), "plugin-b".into(), "k".into());
        assert!(err.is_err());
    }
}
