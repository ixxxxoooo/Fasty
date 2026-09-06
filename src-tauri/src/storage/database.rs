// @author ixxxxoooo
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

        CREATE TABLE IF NOT EXISTS clipboard_categories (
            name TEXT PRIMARY KEY,
            sort_order INTEGER DEFAULT 0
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

        CREATE TABLE IF NOT EXISTS command_shortcuts (
            plugin_id TEXT NOT NULL,
            command_name TEXT NOT NULL,
            shortcut TEXT NOT NULL DEFAULT '',
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (plugin_id, command_name)
        );

        CREATE TABLE IF NOT EXISTS plugin_data (
            plugin_id TEXT NOT NULL,
            key TEXT NOT NULL,
            value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (plugin_id, key)
        );
        ",
    )?;
    migrate_plugins_table(conn)?;
    migrate_clipboard_table(conn)?;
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

/// 迁移 clipboard_history 表结构（增加 is_favorited 字段）
fn migrate_clipboard_table(conn: &Connection) -> SqliteResult<()> {
    let columns: Vec<String> = conn
        .prepare("PRAGMA table_info(clipboard_history)")?
        .query_map([], |row| row.get::<_, String>(1))?
        .filter_map(|r| r.ok())
        .collect();

    if !columns.contains(&"is_favorited".to_string()) {
        conn.execute(
            "ALTER TABLE clipboard_history ADD COLUMN is_favorited INTEGER DEFAULT 0",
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

    // 开启 WAL 模式，提升读写并发；设置 busy_timeout 避免锁竞争报错
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA busy_timeout=5000;
         PRAGMA synchronous=NORMAL;
         PRAGMA foreign_keys=ON;",
    )?;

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
///
/// 连接策略：全局单连接 + Mutex；启动时开启 WAL / busy_timeout，
/// 缩短写冲突等待，读多写少场景下提升并发（真正读写分离留待后续）。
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

/// 批量执行多条写操作（在同一事务中），减少 I/O 开销
pub fn execute_batch_ops(ops: &[(&str, &[&dyn rusqlite::ToSql])]) -> SqliteResult<()> {
    let conn = get_connection();
    let conn = conn.lock().expect("数据库锁被污染");
    let tx = conn.unchecked_transaction()?;
    for (sql, params) in ops {
        tx.execute(sql, *params)?;
    }
    tx.commit()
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

/// 在单个事务内执行多个写操作，保证原子性
///
/// # 参数
/// - `f`: 事务内执行的闭包，返回 Ok 则提交，返回 Err 则回滚
///
/// # 返回值
/// 事务执行结果
pub fn with_transaction<T>(
    f: impl FnOnce(&rusqlite::Transaction<'_>) -> SqliteResult<T>,
) -> SqliteResult<T> {
    let conn = get_connection();
    let mut conn = conn.lock().expect("数据库锁被污染");
    let tx = conn.transaction()?;
    match f(&tx) {
        Ok(value) => {
            tx.commit()?;
            Ok(value)
        }
        Err(e) => {
            let _ = tx.rollback();
            Err(e)
        }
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

    #[test]
    fn test_transaction_commit() {
        ensure_test_db();
        with_transaction(|tx| {
            tx.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
                rusqlite::params!["tx_key", "tx_value"],
            )?;
            Ok(())
        })
        .expect("事务提交失败");

        let value: Option<String> = query_single(
            "SELECT value FROM settings WHERE key = ?1",
            &[&"tx_key"],
            |row| row.get(0),
        )
        .expect("查询失败");
        assert_eq!(value.as_deref(), Some("tx_value"));
    }

    #[test]
    fn test_transaction_rollback() {
        ensure_test_db();
        let result: rusqlite::Result<()> = with_transaction(|tx| {
            tx.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
                rusqlite::params!["rb_key", "rb_value"],
            )?;
            Err(rusqlite::Error::InvalidParameterName(String::from(
                "模拟失败",
            )))
        });
        assert!(result.is_err());

        let value: Option<String> = query_single(
            "SELECT value FROM settings WHERE key = ?1",
            &[&"rb_key"],
            |row| row.get(0),
        )
        .expect("查询失败");
        assert!(value.is_none());
    }

    #[test]
    fn test_wal_mode_enabled() {
        ensure_test_db();
        let mode: String = query_single(
            "PRAGMA journal_mode",
            &[],
            |row| row.get(0),
        )
        .expect("查询失败")
        .unwrap();
        assert_eq!(mode.to_uppercase(), "WAL");
    }
}
