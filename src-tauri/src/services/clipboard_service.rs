// @author ygw
//! 剪贴板历史管理服务

use crate::models::ClipboardEntry;
use crate::storage::database;

/// 获取剪贴板历史记录
pub fn get_history(limit: i64) -> Vec<ClipboardEntry> {
    database::query(
        "SELECT id, content, content_type, source_app, is_pinned, created_at
         FROM clipboard_history
         ORDER BY is_pinned DESC, created_at DESC
         LIMIT ?1",
        &[&limit],
        map_clipboard_row,
    )
    .unwrap_or_default()
}

/// 添加剪贴板条目
pub fn add_entry(content: &str, content_type: &str, source_app: Option<&str>) {
    let _ = database::execute(
        "INSERT INTO clipboard_history (content, content_type, source_app)
         VALUES (?1, ?2, ?3)",
        &[&content, &content_type, &source_app],
    );
}

/// 删除指定剪贴板条目
pub fn delete_entry(id: i64) {
    let _ = database::execute("DELETE FROM clipboard_history WHERE id = ?1", &[&id]);
}

/// 清空剪贴板历史（保留置顶项）
pub fn clear_history() {
    let _ = database::execute("DELETE FROM clipboard_history WHERE is_pinned = 0", &[]);
}

/// 切换置顶状态
pub fn toggle_pin(id: i64) {
    let _ = database::execute(
        "UPDATE clipboard_history SET is_pinned = CASE WHEN is_pinned = 1 THEN 0 ELSE 1 END
         WHERE id = ?1",
        &[&id],
    );
}

/// 搜索剪贴板历史（供后续命令层扩展使用）
#[allow(dead_code)]
pub fn search_history(query: &str) -> Vec<ClipboardEntry> {
    if query.trim().is_empty() {
        return get_history(50);
    }

    let pattern = format!("%{}%", query);
    database::query(
        "SELECT id, content, content_type, source_app, is_pinned, created_at
         FROM clipboard_history
         WHERE content LIKE ?1
         ORDER BY is_pinned DESC, created_at DESC
         LIMIT 50",
        &[&pattern.as_str()],
        map_clipboard_row,
    )
    .unwrap_or_default()
}

/// 映射数据库行到剪贴板条目
fn map_clipboard_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ClipboardEntry> {
    Ok(ClipboardEntry {
        id: row.get(0)?,
        content: row.get(1)?,
        content_type: row.get(2)?,
        source_app: row.get(3)?,
        is_pinned: row.get::<_, i64>(4)? != 0,
        created_at: row.get(5)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::database::ensure_test_db;

    fn setup() {
        ensure_test_db();
    }

    #[test]
    fn test_add_and_get_history() {
        setup();
        add_entry("hello world test_add", "text", Some("Safari"));
        let history = get_history(100);
        let entry = history
            .iter()
            .find(|e| e.content == "hello world test_add")
            .expect("应找到刚添加的条目");
        assert_eq!(entry.content_type, "text");
        assert_eq!(entry.source_app.as_deref(), Some("Safari"));
    }

    #[test]
    fn test_delete_entry() {
        setup();
        add_entry("to delete test", "text", None);
        let id = get_history(100)
            .iter()
            .find(|e| e.content == "to delete test")
            .expect("应找到条目")
            .id;
        delete_entry(id);
        let history = get_history(100);
        assert!(!history.iter().any(|e| e.id == id));
    }

    #[test]
    fn test_clear_history() {
        setup();
        add_entry("clear me test", "text", None);
        clear_history();
        let history = get_history(100);
        assert!(!history.iter().any(|e| e.content == "clear me test" && !e.is_pinned));
    }

    #[test]
    fn test_toggle_pin() {
        setup();
        add_entry("pin me test", "text", None);
        let id = get_history(100)
            .iter()
            .find(|e| e.content == "pin me test")
            .expect("应找到条目")
            .id;
        toggle_pin(id);
        let entry = get_history(100)
            .iter()
            .find(|e| e.id == id)
            .expect("应找到条目")
            .clone();
        assert!(entry.is_pinned);
    }

    #[test]
    fn test_search_history() {
        setup();
        // 先添加再立即搜索，避免被其他测试的 clear_history 清除
        let token = format!("search_test_{}", std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH).unwrap().subsec_nanos());
        add_entry(&token, "text", None);
        let results = search_history(&token);
        assert!(results.iter().any(|e| e.content.contains(&token)));
    }
}
