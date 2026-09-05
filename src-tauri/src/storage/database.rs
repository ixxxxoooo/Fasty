// @author ygw
//! SQLite 数据库连接与表结构管理

use rusqlite::{Connection, Result as SqliteResult, Row};
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use tauri::AppHandle;
use tauri::Manager;

/// 全局数据库连接单例
static DB: OnceLock<Mutex<Connection>> = OnceLock::new();

/// 初始化数据库表结构
fn init_schema(conn: &Connection) -> SqliteResult<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS clipboard_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            content TEXT NOT NULL,
            content_type TEXT NOT NULL DEFAULT 'text',
            source_app TEXT,
            is_pinned INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS search_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            query TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS usage_stats (
            item_id TEXT PRIMARY KEY,
            item_type TEXT NOT NULL,
            count INTEGER DEFAULT 0,
            last_used DATETIME
        );

        CREATE TABLE IF NOT EXISTS favorites (
            item_id TEXT PRIMARY KEY,
            item_type TEXT NOT NULL,
            sort_order INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS plugins (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            enabled INTEGER DEFAULT 1,
            installed INTEGER DEFAULT 1,
            shortcut TEXT DEFAULT '',
            config TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        ",
    )?;
    migrate_plugins_table(conn)?;
    Ok(())
}

/// 迁移 plugins 表结构（兼容旧版本）
fn migrate_plugins_table(conn: &Connection) -> SqliteResult<()> {
    let columns: Vec<String> = conn
        .prepare("PRAGMA table_info(plugins)")?
        .query_map([], |row| row.get::<_, String>(1))?
        .filter_map(|r| r.ok())
        .collect();

    if !columns.contains(&"installed".to_string()) {
        conn.execute(
            "ALTER TABLE plugins ADD COLUMN installed INTEGER DEFAULT 1",
            [],
        )?;
    }
    if !columns.contains(&"shortcut".to_string()) {
        conn.execute(
            "ALTER TABLE plugins ADD COLUMN shortcut TEXT DEFAULT ''",
            [],
        )?;
    }
    if !columns.contains(&"updated_at".to_string()) {
        conn.execute(
            "ALTER TABLE plugins ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP",
            [],
        )?;
    }
    Ok(())
}

/// 在指定路径创建或打开数据库
pub fn init_database_at_path(db_path: &Path) -> SqliteResult<()> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| {
            rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CANTOPEN),
                Some(format!("无法创建数据库目录: {e}")),
            )
        })?;
    }

    let conn = Connection::open(db_path)?;
    init_schema(&conn)?;

    DB.set(Mutex::new(conn)).map_err(|_| {
        rusqlite::Error::SqliteFailure(
            rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_MISUSE),
            Some("数据库已初始化".to_string()),
        )
    })?;

    Ok(())
}

/// 在应用数据目录初始化数据库
pub fn init_database(app_handle: &AppHandle) -> SqliteResult<()> {
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| {
            rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CANTOPEN),
                Some(format!("无法获取应用数据目录: {e}")),
            )
        })?;

    let db_path = app_data_dir.join("fasty.db");
    init_database_at_path(&db_path)
}

/// 获取全局数据库连接
pub fn get_connection() -> &'static Mutex<Connection> {
    DB.get()
        .expect("数据库尚未初始化，请先调用 init_database")
}

/// 执行写操作 SQL
pub fn execute(sql: &str, params: &[&dyn rusqlite::ToSql]) -> SqliteResult<usize> {
    let conn = get_connection();
    let conn = conn.lock().expect("数据库锁被污染");
    conn.execute(sql, params)
}

/// 查询并映射结果行
pub fn query<T, F>(sql: &str, params: &[&dyn rusqlite::ToSql], map_row: F) -> SqliteResult<Vec<T>>
where
    F: FnMut(&Row<'_>) -> SqliteResult<T>,
{
    let conn = get_connection();
    let conn = conn.lock().expect("数据库锁被污染");
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map(params, map_row)?;
    rows.collect()
}

/// 查询单个值
pub fn query_single<T, F>(sql: &str, params: &[&dyn rusqlite::ToSql], mut map_row: F) -> SqliteResult<Option<T>>
where
    F: FnMut(&Row<'_>) -> SqliteResult<T>,
{
    let conn = get_connection();
    let conn = conn.lock().expect("数据库锁被污染");
    let mut stmt = conn.prepare(sql)?;
    let mut rows = stmt.query_map(params, &mut map_row)?;
    match rows.next() {
        Some(row) => Ok(Some(row?)),
        None => Ok(None),
    }
}

#[cfg(test)]
/// 确保测试环境数据库已初始化（进程内单例）
pub fn ensure_test_db() {
    use std::sync::Once;
    static INIT: Once = Once::new();
    INIT.call_once(|| {
        let dir = tempfile::tempdir().expect("创建临时目录失败");
        let db_path = dir.path().join("test.db");
        init_database_at_path(&db_path).expect("初始化测试数据库失败");
        std::mem::forget(dir);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_init_schema() {
        ensure_test_db();
        let count: i64 = query_single(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='settings'",
            &[],
            |row| row.get(0),
        )
        .expect("查询失败")
        .unwrap();
        assert_eq!(count, 1);
    }

    #[test]
    fn test_execute_and_query() {
        ensure_test_db();
        execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
            &[&"test_key", &"test_value"],
        )
        .expect("写入失败");

        let value: Option<String> = query_single(
            "SELECT value FROM settings WHERE key = ?1",
            &[&"test_key"],
            |row| row.get(0),
        )
        .expect("查询失败");

        assert_eq!(value.as_deref(), Some("test_value"));
    }
}
