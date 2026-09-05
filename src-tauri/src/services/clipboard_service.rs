// @author ygw
//! 剪贴板历史管理服务 — 后台监听（文本+图片） + CRUD + 收藏 + 搜索

use crate::models::ClipboardEntry;
use crate::storage::database;
use log::{debug, error, info, warn};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use std::thread;
use std::time::Duration;

/// 后台监听器运行标志
static MONITOR_RUNNING: AtomicBool = AtomicBool::new(false);

/// 上一次剪贴板内容（用于去重）
static LAST_CONTENT: std::sync::OnceLock<Mutex<String>> = std::sync::OnceLock::new();

fn last_content() -> &'static Mutex<String> {
    LAST_CONTENT.get_or_init(|| Mutex::new(String::new()))
}

/// 启动后台剪贴板监听线程
///
/// 每 800ms 轮询一次系统剪贴板，发现新内容自动写入数据库。
/// 只支持文本类型；图片/文件需系统 API 支持，预留类型字段。
pub fn start_monitor() {
    if MONITOR_RUNNING.swap(true, Ordering::SeqCst) {
        debug!("[clipboard] 监听线程已在运行，跳过重复启动");
        return;
    }
    info!("[clipboard] 启动后台剪贴板监听");

    thread::spawn(move || {
        let mut board = match arboard::Clipboard::new() {
            Ok(b) => b,
            Err(e) => {
                error!("[clipboard] 无法初始化 arboard: {e}");
                MONITOR_RUNNING.store(false, Ordering::SeqCst);
                return;
            }
        };

        loop {
            if !MONITOR_RUNNING.load(Ordering::SeqCst) {
                info!("[clipboard] 监听线程收到停止信号");
                break;
            }

            // 优先读取文本
            let mut handled = false;
            match board.get_text() {
                Ok(text) => {
                    let trimmed = text.trim().to_string();
                    if !trimmed.is_empty() {
                        let mut last = last_content().lock().unwrap();
                        if *last != trimmed {
                            debug!("[clipboard] 检测到新文本: {}...", &trimmed[..trimmed.len().min(40)]);
                            *last = trimmed.clone();
                            drop(last);
                            add_entry(&trimmed, "text", None);
                        }
                        handled = true;
                    }
                }
                Err(arboard::Error::ContentNotAvailable) => {}
                Err(e) => {
                    warn!("[clipboard] 读取文本失败: {e}");
                }
            }

            // 文本不可用时尝试读取图片
            if !handled {
                match board.get_image() {
                    Ok(img_data) => {
                        // 将图片数据编码为 base64 PNG data URL
                        let base64_str = encode_image_to_base64(&img_data);
                        if !base64_str.is_empty() {
                            let mut last = last_content().lock().unwrap();
                            // 图片内容较大，只比较前 200 字符做去重
                            let prefix = &base64_str[..base64_str.len().min(200)];
                            if !last.starts_with(prefix) {
                                debug!("[clipboard] 检测到新图片 ({}x{})", img_data.width, img_data.height);
                                *last = base64_str.clone();
                                drop(last);
                                add_entry(&base64_str, "image", None);
                            }
                        }
                    }
                    Err(arboard::Error::ContentNotAvailable) => {}
                    Err(e) => {
                        warn!("[clipboard] 读取图片失败: {e}");
                    }
                }
            }

            thread::sleep(Duration::from_millis(800));
        }
    });
}

/// 停止后台剪贴板监听
#[allow(dead_code)]
pub fn stop_monitor() {
    MONITOR_RUNNING.store(false, Ordering::SeqCst);
    info!("[clipboard] 已发送停止信号");
}

/// 将 arboard 图片数据编码为 base64 PNG data URL
fn encode_image_to_base64(img_data: &arboard::ImageData) -> String {
    use base64::Engine;
    use image::{ImageBuffer, RgbaImage};

    let width = img_data.width as u32;
    let height = img_data.height as u32;

    // arboard 返回的是 RGBA 像素数据
    let img: Option<RgbaImage> = ImageBuffer::from_raw(width, height, img_data.bytes.to_vec());
    match img {
        Some(buffer) => {
            let mut png_bytes = Vec::new();
            let mut cursor = std::io::Cursor::new(&mut png_bytes);
            if buffer.write_to(&mut cursor, image::ImageFormat::Png).is_ok() {
                let b64 = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
                format!("data:image/png;base64,{b64}")
            } else {
                warn!("[clipboard] PNG 编码失败");
                String::new()
            }
        }
        None => {
            warn!("[clipboard] 图片数据格式无效: {width}x{height}");
            String::new()
        }
    }
}

// ========================= CRUD =========================

/// 获取剪贴板历史记录
///
/// @param limit 最大条数
/// @param content_type 可选按类型筛选：text / image / file
pub fn get_history(limit: i64, content_type: Option<&str>) -> Vec<ClipboardEntry> {
    let (sql, params): (String, Vec<Box<dyn rusqlite::ToSql>>) = match content_type {
        Some(ct) => (
            "SELECT id, content, content_type, source_app, is_pinned, is_favorited, created_at
             FROM clipboard_history
             WHERE content_type = ?1
             ORDER BY is_pinned DESC, created_at DESC
             LIMIT ?2"
                .to_string(),
            vec![Box::new(ct.to_string()), Box::new(limit)],
        ),
        None => (
            "SELECT id, content, content_type, source_app, is_pinned, is_favorited, created_at
             FROM clipboard_history
             ORDER BY is_pinned DESC, created_at DESC
             LIMIT ?1"
                .to_string(),
            vec![Box::new(limit)],
        ),
    };

    let param_refs: Vec<&dyn rusqlite::ToSql> = params.iter().map(|p| p.as_ref()).collect();
    database::query(&sql, &param_refs, map_clipboard_row).unwrap_or_default()
}

/// 获取收藏条目
pub fn get_favorites(limit: i64) -> Vec<ClipboardEntry> {
    database::query(
        "SELECT id, content, content_type, source_app, is_pinned, is_favorited, created_at
         FROM clipboard_history
         WHERE is_favorited = 1
         ORDER BY is_pinned DESC, created_at DESC
         LIMIT ?1",
        &[&limit],
        map_clipboard_row,
    )
    .unwrap_or_default()
}

/// 添加剪贴板条目（自动去重：与最新条目相同则跳过）
pub fn add_entry(content: &str, content_type: &str, source_app: Option<&str>) {
    // 去重：检查最新条目
    let latest: Option<String> = database::query_single(
        "SELECT content FROM clipboard_history ORDER BY created_at DESC LIMIT 1",
        &[],
        |row| row.get(0),
    )
    .unwrap_or(None);

    if let Some(ref last) = latest {
        if last == content {
            return; // 与最新条目完全相同，跳过
        }
    }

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

/// 清空剪贴板历史（保留置顶和收藏项）
pub fn clear_history() {
    let _ = database::execute(
        "DELETE FROM clipboard_history WHERE is_pinned = 0 AND is_favorited = 0",
        &[],
    );
}

/// 切换置顶状态
pub fn toggle_pin(id: i64) {
    let _ = database::execute(
        "UPDATE clipboard_history SET is_pinned = CASE WHEN is_pinned = 1 THEN 0 ELSE 1 END
         WHERE id = ?1",
        &[&id],
    );
}

/// 切换收藏状态
pub fn toggle_favorite(id: i64) {
    let _ = database::execute(
        "UPDATE clipboard_history SET is_favorited = CASE WHEN is_favorited = 1 THEN 0 ELSE 1 END
         WHERE id = ?1",
        &[&id],
    );
}

/// 搜索剪贴板历史
pub fn search_history(query: &str, limit: i64) -> Vec<ClipboardEntry> {
    if query.trim().is_empty() {
        return get_history(limit, None);
    }

    let pattern = format!("%{}%", query);
    database::query(
        "SELECT id, content, content_type, source_app, is_pinned, is_favorited, created_at
         FROM clipboard_history
         WHERE content LIKE ?1
         ORDER BY is_pinned DESC, created_at DESC
         LIMIT ?2",
        &[&pattern.as_str(), &limit],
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
        is_favorited: row.get::<_, i64>(5)? != 0,
        created_at: row.get(6)?,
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
        let history = get_history(100, None);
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
        let id = get_history(100, None)
            .iter()
            .find(|e| e.content == "to delete test")
            .expect("应找到条目")
            .id;
        delete_entry(id);
        let history = get_history(100, None);
        assert!(!history.iter().any(|e| e.id == id));
    }

    #[test]
    fn test_clear_history() {
        setup();
        add_entry("clear me test", "text", None);
        clear_history();
        let history = get_history(100, None);
        assert!(!history.iter().any(|e| e.content == "clear me test" && !e.is_pinned && !e.is_favorited));
    }

    #[test]
    fn test_toggle_pin() {
        setup();
        add_entry("pin me test", "text", None);
        let id = get_history(100, None)
            .iter()
            .find(|e| e.content == "pin me test")
            .expect("应找到条目")
            .id;
        toggle_pin(id);
        let entry = get_history(100, None)
            .iter()
            .find(|e| e.id == id)
            .expect("应找到条目")
            .clone();
        assert!(entry.is_pinned);
    }

    #[test]
    fn test_toggle_favorite() {
        setup();
        add_entry("fav me test", "text", None);
        let id = get_history(100, None)
            .iter()
            .find(|e| e.content == "fav me test")
            .expect("应找到条目")
            .id;
        toggle_favorite(id);
        let entry = get_history(100, None)
            .iter()
            .find(|e| e.id == id)
            .expect("应找到条目")
            .clone();
        assert!(entry.is_favorited);
    }

    #[test]
    fn test_search_history() {
        setup();
        let token = format!(
            "search_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .subsec_nanos()
        );
        add_entry(&token, "text", None);
        let results = search_history(&token, 50);
        assert!(results.iter().any(|e| e.content.contains(&token)));
    }

    #[test]
    fn test_get_favorites() {
        setup();
        add_entry("favorites test", "text", None);
        let id = get_history(100, None)
            .iter()
            .find(|e| e.content == "favorites test")
            .expect("应找到条目")
            .id;
        toggle_favorite(id);
        let favs = get_favorites(100);
        assert!(favs.iter().any(|e| e.id == id && e.is_favorited));
    }
}
