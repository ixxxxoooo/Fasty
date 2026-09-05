// @author ygw
//! 剪贴板历史管理服务 — 后台监听（文本+图片） + CRUD + 收藏 + 搜索

use crate::models::ClipboardEntry;
use crate::storage::database;
use log::{debug, error, info, warn};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex, OnceLock,
};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// 后台监听器运行标志
static MONITOR_RUNNING: AtomicBool = AtomicBool::new(false);

/// 上一次剪贴板内容（用于去重）
static LAST_CONTENT: OnceLock<Mutex<String>> = OnceLock::new();

/// 应用句柄（用于 emit clipboard-change）
static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();

/// 单条图片最大原始字节数
const MAX_IMAGE_BYTES: usize = 1_500_000;
/// 文本单条最大字符数
const MAX_TEXT_CHARS: usize = 500_000;

fn last_content() -> &'static Mutex<String> {
    LAST_CONTENT.get_or_init(|| Mutex::new(String::new()))
}

/// 注册 AppHandle 供监听线程发事件
pub fn set_app_handle(app: AppHandle) {
    let _ = APP_HANDLE.set(app);
}

/// 是否正在监听
pub fn is_monitoring() -> bool {
    MONITOR_RUNNING.load(Ordering::SeqCst)
}

/// 按设置启停监听
pub fn set_monitor_enabled(enabled: bool) {
    if enabled {
        start_monitor();
    } else {
        stop_monitor();
    }
}

/// 启动后台剪贴板监听线程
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

            let mut handled = false;
            match board.get_text() {
                Ok(text) => {
                    let trimmed = text.trim().to_string();
                    if !trimmed.is_empty() {
                        let mut last = last_content().lock().unwrap();
                        if *last != trimmed {
                            debug!(
                                "[clipboard] 检测到新文本: {}...",
                                &trimmed[..trimmed.len().min(40)]
                            );
                            *last = trimmed.clone();
                            drop(last);
                            if let Some(entry) = add_entry(&trimmed, "text", None) {
                                emit_clipboard_change(&entry);
                            }
                        }
                        handled = true;
                    }
                }
                Err(arboard::Error::ContentNotAvailable) => {}
                Err(e) => {
                    warn!("[clipboard] 读取文本失败: {e}");
                }
            }

            if !handled {
                match board.get_image() {
                    Ok(img_data) => {
                        let raw_len = img_data.bytes.len();
                        if raw_len > MAX_IMAGE_BYTES {
                            warn!(
                                "[clipboard] 图片过大已跳过: {} bytes (上限 {MAX_IMAGE_BYTES})",
                                raw_len
                            );
                        } else {
                            let base64_str = encode_image_to_base64(&img_data);
                            if !base64_str.is_empty() {
                                let mut last = last_content().lock().unwrap();
                                let prefix = &base64_str[..base64_str.len().min(200)];
                                if !last.starts_with(prefix) {
                                    debug!(
                                        "[clipboard] 检测到新图片 ({}x{})",
                                        img_data.width, img_data.height
                                    );
                                    *last = base64_str.clone();
                                    drop(last);
                                    if let Some(entry) = add_entry(&base64_str, "image", None) {
                                        emit_clipboard_change(&entry);
                                    }
                                }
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
pub fn stop_monitor() {
    MONITOR_RUNNING.store(false, Ordering::SeqCst);
    info!("[clipboard] 已发送停止信号");
}

fn emit_clipboard_change(entry: &ClipboardEntry) {
    if let Some(app) = APP_HANDLE.get() {
        if let Err(e) = app.emit("clipboard-change", entry) {
            warn!("[clipboard] emit clipboard-change 失败: {e}");
        }
    }
}

fn encode_image_to_base64(img_data: &arboard::ImageData) -> String {
    use base64::Engine;
    use image::{ImageBuffer, RgbaImage};

    let width = img_data.width as u32;
    let height = img_data.height as u32;

    let img: Option<RgbaImage> = ImageBuffer::from_raw(width, height, img_data.bytes.to_vec());
    match img {
        Some(buffer) => {
            let mut png_bytes = Vec::new();
            let mut cursor = std::io::Cursor::new(&mut png_bytes);
            if buffer.write_to(&mut cursor, image::ImageFormat::Png).is_ok() {
                if png_bytes.len() > MAX_IMAGE_BYTES {
                    warn!("[clipboard] PNG 过大已跳过: {} bytes", png_bytes.len());
                    return String::new();
                }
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

fn history_limit_setting() -> i64 {
    crate::services::settings_service::get_setting("clipboard_limit")
        .and_then(|v| v.parse::<i64>().ok())
        .filter(|n| *n > 0)
        .unwrap_or(100)
}

fn enforce_history_limit() {
    let limit = history_limit_setting();
    let count: i64 = database::query_single(
        "SELECT COUNT(*) FROM clipboard_history",
        &[],
        |row| row.get(0),
    )
    .ok()
    .flatten()
    .unwrap_or(0);
    if count <= limit {
        return;
    }
    let to_delete = count - limit;
    let _ = database::execute(
        "DELETE FROM clipboard_history
         WHERE id IN (
           SELECT id FROM clipboard_history
           WHERE is_pinned = 0 AND is_favorited = 0
           ORDER BY created_at ASC
           LIMIT ?1
         )",
        &[&to_delete],
    );
}

/// 获取剪贴板历史记录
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

/// 添加剪贴板条目；成功返回写入后的条目
pub fn add_entry(content: &str, content_type: &str, source_app: Option<&str>) -> Option<ClipboardEntry> {
    if content_type == "text" && content.chars().count() > MAX_TEXT_CHARS {
        warn!(
            "[clipboard] 文本过长已拒绝: {} chars",
            content.chars().count()
        );
        return None;
    }
    if content_type == "image" && content.len() > MAX_IMAGE_BYTES * 2 {
        warn!("[clipboard] 图片 data URL 过大已跳过");
        return None;
    }

    let latest: Option<String> = database::query_single(
        "SELECT content FROM clipboard_history ORDER BY created_at DESC LIMIT 1",
        &[],
        |row| row.get(0),
    )
    .unwrap_or(None);

    if let Some(ref last) = latest {
        if last == content {
            return None;
        }
    }

    let _ = database::execute(
        "INSERT INTO clipboard_history (content, content_type, source_app)
         VALUES (?1, ?2, ?3)",
        &[&content, &content_type, &source_app],
    );

    enforce_history_limit();

    database::query_single(
        "SELECT id, content, content_type, source_app, is_pinned, is_favorited, created_at
         FROM clipboard_history
         ORDER BY id DESC LIMIT 1",
        &[],
        map_clipboard_row,
    )
    .ok()
    .flatten()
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

/// 搜索剪贴板历史（跳过图片大字段）
pub fn search_history(query: &str, limit: i64) -> Vec<ClipboardEntry> {
    if query.trim().is_empty() {
        return get_history(limit, None);
    }

    let pattern = format!("%{}%", query);
    database::query(
        "SELECT id, content, content_type, source_app, is_pinned, is_favorited, created_at
         FROM clipboard_history
         WHERE content LIKE ?1 AND content_type != 'image'
         ORDER BY is_pinned DESC, created_at DESC
         LIMIT ?2",
        &[&pattern.as_str(), &limit],
        map_clipboard_row,
    )
    .unwrap_or_default()
}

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
        let unique = format!(
            "to delete test {}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        add_entry(&unique, "text", None);
        let id = get_history(100, None)
            .iter()
            .find(|e| e.content == unique)
            .expect("应找到条目")
            .id;
        delete_entry(id);
        let still = get_history(100, None).iter().any(|e| e.content == unique);
        assert!(!still);
    }

    #[test]
    fn test_monitor_flag_toggle() {
        stop_monitor();
        assert!(!is_monitoring());
        stop_monitor();
        assert!(!is_monitoring());
    }

    #[test]
    fn test_oversized_text_rejected() {
        setup();
        let huge = "x".repeat(MAX_TEXT_CHARS + 10);
        assert!(add_entry(&huge, "text", None).is_none());
    }
}
