// @author ixxxxoooo
//! SQLite 数据库连接与表结构管理
//!
//! 连接策略：读写分离 — 1 个写连接（Mutex）+ 多个只读连接（轮询池）。
//! WAL 模式天然支持 1 Writer + N Reader 并发；写锁仅在写入时持有，
//! 读查询从只读连接池获取，互不阻塞。

use rusqlite::{Connection, OpenFlags, Result as SqliteResult, Row};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock};
use tauri::AppHandle;
use tauri::Manager;

/// 只读连接池大小
const READ_POOL_SIZE: usize = 6;

/// 全局写连接（独占写入）
static WRITE_CONN: OnceLock<Mutex<Connection>> = OnceLock::new();

/// 全局只读连接池（多读者并发）
static READ_POOL: OnceLock<Vec<Mutex<Connection>>> = OnceLock::new();

/// 轮询计数器，用于在只读连接间负载均衡
static READ_COUNTER: AtomicUsize = AtomicUsize::new(0);

/// 数据库文件路径（供只读连接池初始化使用）
static DB_PATH: OnceLock<PathBuf> = OnceLock::new();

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

        -- TODO: 预留表，待 v2.0 剪贴板分类功能实现后启用
        CREATE TABLE IF NOT EXISTS clipboard_categories (
            name TEXT PRIMARY KEY,
            sort_order INTEGER DEFAULT 0
        );

        -- TODO: 预留表，待 v2.0 搜索历史功能实现后启用
        CREATE TABLE IF NOT EXISTS search_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            query TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- TODO: 预留表，待 v2.0 使用统计功能实现后启用
        CREATE TABLE IF NOT EXISTS usage_stats (
            item_id TEXT PRIMARY KEY,
            item_type TEXT NOT NULL,
            count INTEGER DEFAULT 0,
            last_used DATETIME
        );

        -- TODO: 预留表，待 v2.0 收藏功能实现后启用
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

        -- 索引：加速剪贴板历史按时间排序查询
        CREATE INDEX IF NOT EXISTS idx_clip_created
            ON clipboard_history(created_at DESC);
        -- 索引：加速按类型过滤
        CREATE INDEX IF NOT EXISTS idx_clip_type
            ON clipboard_history(content_type);
        -- 索引：加速插件数据按 plugin_id 查询
        CREATE INDEX IF NOT EXISTS idx_plugin_data_pid
            ON plugin_data(plugin_id);

        -- 通用定时提醒表（系统能力，由插件注册）
        CREATE TABLE IF NOT EXISTS reminders (
            plugin_id TEXT NOT NULL,
            reminder_id TEXT NOT NULL,
            fire_at INTEGER NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            body TEXT NOT NULL DEFAULT '',
            fired INTEGER NOT NULL DEFAULT 0,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (plugin_id, reminder_id)
        );
        CREATE INDEX IF NOT EXISTS idx_reminders_due
            ON reminders(fired, fire_at);

        -- 离线简明词典表：0 常驻内存，基于 B-Tree 索引极速点查
        CREATE TABLE IF NOT EXISTS dictionary (
            word TEXT PRIMARY KEY,
            phonetic TEXT NOT NULL DEFAULT '',
            definition TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_dict_word ON dictionary(word);
        CREATE INDEX IF NOT EXISTS idx_dict_definition ON dictionary(definition);
        ",
    )?;
    migrate_plugins_table(conn)?;
    migrate_clipboard_table(conn)?;
    migrate_reminders_table(conn)?;
    // 迁移完成后创建依赖迁移字段的索引
    create_post_migration_indexes(conn)?;
    init_clipboard_fts(conn)?;
    Ok(())
}

/// 创建剪贴板 FTS5 全文索引表（外部内容表，rowid 映射 clipboard_history.id）
fn init_clipboard_fts(conn: &Connection) -> SqliteResult<()> {
    conn.execute_batch(
        "CREATE VIRTUAL TABLE IF NOT EXISTS clipboard_fts USING fts5(
            content,
            content_rowid='id',
            tokenize='unicode61'
        );",
    )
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

/// 迁移 reminders 表（兼容旧库：若不存在则创建）
fn migrate_reminders_table(conn: &Connection) -> SqliteResult<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS reminders (
            plugin_id TEXT NOT NULL,
            reminder_id TEXT NOT NULL,
            fire_at INTEGER NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            body TEXT NOT NULL DEFAULT '',
            fired INTEGER NOT NULL DEFAULT 0,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (plugin_id, reminder_id)
        );
        CREATE INDEX IF NOT EXISTS idx_reminders_due
            ON reminders(fired, fire_at);
        ",
    )?;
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

/// 创建依赖迁移字段的索引（在迁移完成后调用）
fn create_post_migration_indexes(conn: &Connection) -> SqliteResult<()> {
    conn.execute_batch(
        "CREATE INDEX IF NOT EXISTS idx_clip_favorited
            ON clipboard_history(is_favorited)
            WHERE is_favorited = 1;",
    )
}

/// 为连接设置公共 PRAGMA（WAL / busy_timeout 等）
fn apply_pragmas(conn: &Connection) -> SqliteResult<()> {
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA busy_timeout=5000;
         PRAGMA synchronous=NORMAL;
         PRAGMA foreign_keys=ON;",
    )
}

/// 创建一个只读连接
fn open_read_connection(db_path: &Path) -> SqliteResult<Connection> {
    let conn = Connection::open_with_flags(
        db_path,
        OpenFlags::SQLITE_OPEN_READ_ONLY
            | OpenFlags::SQLITE_OPEN_NO_MUTEX
            | OpenFlags::SQLITE_OPEN_URI,
    )?;
    conn.execute_batch(
        "PRAGMA busy_timeout=5000;
         PRAGMA synchronous=NORMAL;",
    )?;
    Ok(conn)
}

/// 在指定路径创建或打开数据库（写连接 + 只读连接池）
pub fn init_database_at_path(db_path: &Path) -> SqliteResult<()> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| {
            rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_CANTOPEN),
                Some(format!("无法创建数据库目录: {e}")),
            )
        })?;
    }

    // ── 写连接 ──
    let write_conn = Connection::open(db_path)?;
    apply_pragmas(&write_conn)?;
    init_schema(&write_conn)?;

    WRITE_CONN.set(Mutex::new(write_conn)).map_err(|_| {
        rusqlite::Error::SqliteFailure(
            rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_MISUSE),
            Some("数据库写连接已初始化".to_string()),
        )
    })?;

    // ── 保存路径供后续使用 ──
    let _ = DB_PATH.set(db_path.to_path_buf());

    // ── 只读连接池 ──
    let mut readers = Vec::with_capacity(READ_POOL_SIZE);
    for _ in 0..READ_POOL_SIZE {
        let r = open_read_connection(db_path)?;
        readers.push(Mutex::new(r));
    }
    READ_POOL.set(readers).map_err(|_| {
        rusqlite::Error::SqliteFailure(
            rusqlite::ffi::Error::new(rusqlite::ffi::SQLITE_MISUSE),
            Some("只读连接池已初始化".to_string()),
        )
    })?;

    Ok(())
}

/// 在应用数据目录初始化数据库
///
/// 连接策略：读写分离 — 1 个写连接（Mutex）+ 6 个只读连接（轮询池）。
/// WAL 模式支持 1 Writer + N Reader 并发；写操作独占写锁，读操作从
/// 只读连接池轮询获取，互不阻塞。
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

/// 检查数据库是否已完成初始化
pub fn is_initialized() -> bool {
    WRITE_CONN.get().is_some() && READ_POOL.get().is_some()
}

/// 获取写连接（兼容旧 API，等同于获取写锁）
pub fn get_connection() -> &'static Mutex<Connection> {
    WRITE_CONN
        .get()
        .expect("数据库尚未初始化，请先调用 init_database")
}

/// 获取一个只读连接（轮询负载均衡）
fn get_read_connection() -> &'static Mutex<Connection> {
    let pool = READ_POOL
        .get()
        .expect("只读连接池尚未初始化，请先调用 init_database");
    let idx = READ_COUNTER.fetch_add(1, Ordering::Relaxed) % pool.len();
    &pool[idx]
}

// ───────────────── 写操作 API（使用写连接） ─────────────────

/// 执行写操作 SQL
pub fn execute(sql: &str, params: &[&dyn rusqlite::ToSql]) -> SqliteResult<usize> {
    let conn = get_connection();
    let conn = conn.lock().expect("写连接锁被污染");
    conn.execute(sql, params)
}

/// 批量执行多条写操作（在同一事务中），减少 I/O 开销
pub fn execute_batch_ops(ops: &[(&str, &[&dyn rusqlite::ToSql])]) -> SqliteResult<()> {
    let conn = get_connection();
    let conn = conn.lock().expect("写连接锁被污染");
    let tx = conn.unchecked_transaction()?;
    for (sql, params) in ops {
        tx.execute(sql, *params)?;
    }
    tx.commit()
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
    let mut conn = conn.lock().expect("写连接锁被污染");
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

// ───────────────── 读操作 API（使用只读连接池） ─────────────────

/// 查询并映射结果行（使用只读连接，不阻塞写操作）
pub fn query<T, F>(sql: &str, params: &[&dyn rusqlite::ToSql], map_row: F) -> SqliteResult<Vec<T>>
where
    F: FnMut(&Row<'_>) -> SqliteResult<T>,
{
    let conn = get_read_connection();
    let conn = conn.lock().expect("只读连接锁被污染");
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map(params, map_row)?;
    rows.collect()
}

/// 查询单个值（使用只读连接，不阻塞写操作）
pub fn query_single<T, F>(sql: &str, params: &[&dyn rusqlite::ToSql], mut map_row: F) -> SqliteResult<Option<T>>
where
    F: FnMut(&Row<'_>) -> SqliteResult<T>,
{
    let conn = get_read_connection();
    let conn = conn.lock().expect("只读连接锁被污染");
    let mut stmt = conn.prepare(sql)?;
    let mut rows = stmt.query_map(params, &mut map_row)?;
    match rows.next() {
        Some(row) => Ok(Some(row?)),
        None => Ok(None),
    }
}

// ───────────────── 兼容 API（旧代码渐进迁移） ─────────────────

/// 使用写连接执行查询（需要在写事务上下文中读取时使用）
#[allow(dead_code)]
pub fn query_with_write<T, F>(sql: &str, params: &[&dyn rusqlite::ToSql], map_row: F) -> SqliteResult<Vec<T>>
where
    F: FnMut(&Row<'_>) -> SqliteResult<T>,
{
    let conn = get_connection();
    let conn = conn.lock().expect("写连接锁被污染");
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map(params, map_row)?;
    rows.collect()
}

/// 使用写连接查询单个值
#[allow(dead_code)]
pub fn query_single_with_write<T, F>(sql: &str, params: &[&dyn rusqlite::ToSql], mut map_row: F) -> SqliteResult<Option<T>>
where
    F: FnMut(&Row<'_>) -> SqliteResult<T>,
{
    let conn = get_connection();
    let conn = conn.lock().expect("写连接锁被污染");
    let mut stmt = conn.prepare(sql)?;
    let mut rows = stmt.query_map(params, &mut map_row)?;
    match rows.next() {
        Some(row) => Ok(Some(row?)),
        None => Ok(None),
    }
}

#[cfg(test)]
/// 确保测试环境数据库已初始化（进程内单例，含写连接+只读连接池）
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
        // 写操作走写连接
        execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
            &[&"test_key", &"test_value"],
        )
        .expect("写入失败");

        // 读操作走只读连接池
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
        // 只读连接也能查询 PRAGMA
        let mode: String = query_single(
            "PRAGMA journal_mode",
            &[],
            |row| row.get(0),
        )
        .expect("查询失败")
        .unwrap();
        assert_eq!(mode.to_uppercase(), "WAL");
    }

    #[test]
    fn test_read_pool_round_robin() {
        ensure_test_db();
        // 验证只读连接池轮询不会 panic
        for _ in 0..READ_POOL_SIZE * 3 {
            let _conn = get_read_connection();
        }
    }

    #[test]
    fn test_clipboard_indexes_exist() {
        ensure_test_db();
        let indexes: Vec<String> = query(
            "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='clipboard_history'",
            &[],
            |row| row.get(0),
        )
        .expect("查询索引失败");
        assert!(indexes.iter().any(|n| n == "idx_clip_created"), "缺少 idx_clip_created 索引");
        assert!(indexes.iter().any(|n| n == "idx_clip_type"), "缺少 idx_clip_type 索引");
    }
}
