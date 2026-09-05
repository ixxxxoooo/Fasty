-- Fasty 核心数据表 — SQLite
-- @author ygw
-- @date 2026-09-05

-- 用户设置
CREATE TABLE IF NOT EXISTS settings (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 剪贴板历史
CREATE TABLE IF NOT EXISTS clipboard_history (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    content      TEXT NOT NULL,
    content_type TEXT NOT NULL DEFAULT 'text',   -- text / image / file
    source_app   TEXT,                           -- 来源应用
    is_pinned    INTEGER DEFAULT 0,
    created_at   DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 使用频率统计
CREATE TABLE IF NOT EXISTS usage_stats (
    item_id   TEXT PRIMARY KEY,
    item_type TEXT NOT NULL,        -- tool / plugin / command
    count     INTEGER DEFAULT 0,
    last_used DATETIME
);

-- 收藏
CREATE TABLE IF NOT EXISTS favorites (
    item_id    TEXT PRIMARY KEY,
    item_type  TEXT NOT NULL,
    sort_order INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 插件信息
CREATE TABLE IF NOT EXISTS plugins (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    version      TEXT NOT NULL,
    author       TEXT,
    description  TEXT,
    status       TEXT DEFAULT 'enabled',    -- enabled / disabled
    installed_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 默认设置数据
INSERT OR IGNORE INTO settings (key, value) VALUES ('theme', 'system');
INSERT OR IGNORE INTO settings (key, value) VALUES ('language', 'zh-CN');
INSERT OR IGNORE INTO settings (key, value) VALUES ('shortcut', 'Option+Space');
INSERT OR IGNORE INTO settings (key, value) VALUES ('result_count', '10');
