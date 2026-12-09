// @author ixxxxoooo
//! 剪贴板历史管理服务 — 后台监听（文本+图片） + CRUD + 收藏 + 搜索
//!
//! 图片存储策略（业界常见做法，参考 Maccy / Paste）：
//! - 图片以 PNG 文件落盘到 ~/.fasty/clipboard/
//! - SQLite 仅存文件路径与元数据，避免 base64 膨胀塞库
//! - 用指纹去重，同一剪贴板内容只处理一次（含跳过场景）

use crate::error::AppResult;
use crate::models::ClipboardEntry;
use crate::services::lock_util::LockRecover;
use crate::storage::database;
use log::{debug, error, info, warn};
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    Mutex, OnceLock,
};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

/// 后台监听器运行标志
static MONITOR_RUNNING: AtomicBool = AtomicBool::new(false);

/// 上一次内容指纹（文本哈希 / 图片指纹）
static LAST_FINGERPRINT: OnceLock<Mutex<String>> = OnceLock::new();

/// 上一轮轮询时的文本哈希（用于跳过无变化的图片读取）
static LAST_POLL_TEXT_HASH: OnceLock<Mutex<String>> = OnceLock::new();

/// 内容变更序列号（每次检测到新内容时递增）
static CHANGE_SEQUENCE: AtomicU64 = AtomicU64::new(0);

/// 应用句柄（用于 emit clipboard-change）
static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();

/// 轮询间隔阶梯（ms）：无变化时逐步退避，检测到变化后恢复首档
const POLL_INTERVALS: [u64; 4] = [300, 500, 800, 1000];

/// 文本单条最大字符数
const MAX_TEXT_CHARS: usize = 500_000;
/// 落盘 PNG 最大字节数（25MB，磁盘存图可远大于 base64-in-DB）
const MAX_PNG_BYTES: usize = 25 * 1024 * 1024;

fn last_fingerprint() -> &'static Mutex<String> {
    LAST_FINGERPRINT.get_or_init(|| Mutex::new(String::new()))
}

fn last_poll_text_hash() -> &'static Mutex<String> {
    LAST_POLL_TEXT_HASH.get_or_init(|| Mutex::new(String::new()))
}

/// 计算文本哈希指纹，避免在内存中存储全文
fn hash_fingerprint(text: &str) -> String {
    let mut hasher = DefaultHasher::new();
    text.hash(&mut hasher);
    format!("{:x}", hasher.finish())
}

/// 无变化时将轮询间隔退到下一档（最大 1000ms）
fn backoff_poll_interval(current_ms: u64) -> u64 {
    if let Some(idx) = POLL_INTERVALS.iter().position(|&v| v == current_ms) {
        POLL_INTERVALS
            .get(idx + 1)
            .copied()
            .unwrap_or(POLL_INTERVALS[POLL_INTERVALS.len() - 1])
    } else {
        POLL_INTERVALS[0]
    }
}

/// 注册 AppHandle 供监听线程发事件
pub fn set_app_handle(app: AppHandle) {
    let _ = APP_HANDLE.set(app);
}

/// 是否正在监听
#[cfg(test)]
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

/// 剪贴板图片存储目录 `~/.fasty/clipboard/`
fn clipboard_image_dir() -> AppResult<PathBuf> {
    let home = dirs::home_dir().ok_or_else(|| "无法获取 home 目录".to_string())?;
    let dir = home.join(".fasty/clipboard");
    fs::create_dir_all(&dir).map_err(|e| format!("创建剪贴板图片目录失败: {e}"))?;
    Ok(dir)
}

/// 计算图片指纹（尺寸 + 采样哈希），用于去重且不依赖整图 base64
fn image_fingerprint(img: &arboard::ImageData) -> String {
    let bytes = &img.bytes;
    let len = bytes.len();
    let mut hash: u64 = 0xcbf29ce484222325;
    // FNV-1a 采样：头/中/尾各最多 2KB
    let sample = |start: usize, end: usize, h: &mut u64| {
        for b in &bytes[start.min(len)..end.min(len)] {
            *h ^= u64::from(*b);
            *h = h.wrapping_mul(0x100000001b3);
        }
    };
    sample(0, 2048, &mut hash);
    if len > 4096 {
        let mid = len / 2;
        sample(mid.saturating_sub(1024), mid + 1024, &mut hash);
        sample(len.saturating_sub(2048), len, &mut hash);
    }
    format!("img:{}x{}:{}:{:x}", img.width, img.height, len, hash)
}

/// 若指纹与上次相同则返回 true；否则更新并返回 false
fn is_duplicate_and_mark(fingerprint: &str) -> bool {
    let mut last = last_fingerprint().lock_or_recover();
    if *last == fingerprint {
        return true;
    }
    *last = fingerprint.to_string();
    false
}

/// 将 RGBA 图片编码并写入磁盘，返回绝对路径
fn save_image_to_disk(img_data: &arboard::ImageData) -> AppResult<String> {
    use image::{ImageBuffer, RgbaImage};

    let width = img_data.width as u32;
    let height = img_data.height as u32;
    let img: RgbaImage = ImageBuffer::from_raw(width, height, img_data.bytes.to_vec())
        .ok_or_else(|| format!("图片数据无效: {width}x{height}"))?;

    let mut png_bytes = Vec::new();
    {
        let mut cursor = std::io::Cursor::new(&mut png_bytes);
        img.write_to(&mut cursor, image::ImageFormat::Png)
            .map_err(|e| format!("PNG 编码失败: {e}"))?;
    }

    if png_bytes.len() > MAX_PNG_BYTES {
        return Err(format!("PNG 过大: {} bytes (上限 {MAX_PNG_BYTES})", png_bytes.len()).into());
    }

    let dir = clipboard_image_dir()?;
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let path = dir.join(format!("clip_{ts}.png"));
    fs::write(&path, &png_bytes).map_err(|e| format!("写入剪贴板图片失败: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

/// 删除落盘图片（仅限 clipboard 目录内）
fn maybe_delete_image_file(content: &str) {
    let path = Path::new(content);
    if !path.is_absolute() || !path.exists() {
        return;
    }
    if let Ok(dir) = clipboard_image_dir() {
        if path.starts_with(&dir) {
            if let Err(e) = fs::remove_file(path) {
                warn!("[clipboard] 删除图片文件失败: {e}");
            }
        }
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

        let mut poll_interval_ms = POLL_INTERVALS[0];
        let mut last_change_count = crate::services::window_detector::get_pasteboard_change_count();

        loop {
            if !MONITOR_RUNNING.load(Ordering::SeqCst) {
                info!("[clipboard] 监听线程收到停止信号");
                break;
            }

            // macOS 下优先使用原生 NSPasteboard changeCount 检测剪贴板变动（零开销、支持同文本重复制）
            let current_change_count =
                crate::services::window_detector::get_pasteboard_change_count();
            if current_change_count != -1 {
                if current_change_count == last_change_count {
                    poll_interval_ms = backoff_poll_interval(poll_interval_ms);
                    thread::sleep(Duration::from_millis(poll_interval_ms));
                    continue;
                }
                last_change_count = current_change_count;
                poll_interval_ms = POLL_INTERVALS[0];
            } else {
                // 非 macOS 或获取失败时，走文本哈希对比兜底
                let text_result = board.get_text();
                let poll_hash = match &text_result {
                    Ok(text) => hash_fingerprint(text.trim()),
                    Err(_) => hash_fingerprint(""),
                };

                {
                    let last = last_poll_text_hash().lock_or_recover();
                    if *last == poll_hash {
                        poll_interval_ms = backoff_poll_interval(poll_interval_ms);
                        thread::sleep(Duration::from_millis(poll_interval_ms));
                        continue;
                    }
                }
                *last_poll_text_hash().lock_or_recover() = poll_hash;
                poll_interval_ms = POLL_INTERVALS[0];
            }

            // 获取当前前台活跃应用名称
            let source_app = crate::services::window_detector::get_frontmost_app_name();

            let mut handled = false;
            match board.get_text() {
                Ok(text) => {
                    let trimmed = text.trim().to_string();
                    if !trimmed.is_empty() {
                        CHANGE_SEQUENCE.fetch_add(1, Ordering::SeqCst);
                        debug!(
                            "[clipboard] 检测到剪贴板文本 (来源: {:?}): {}...",
                            source_app,
                            &trimmed[..trimmed.len().min(40)]
                        );
                        if let Some(entry) = add_entry(&trimmed, "text", source_app.as_deref()) {
                            emit_clipboard_change(&entry);
                        }
                        handled = true;
                    }
                }
                Err(arboard::Error::ContentNotAvailable) => {}
                Err(e) => {
                    warn!("[clipboard] 读取文本失败: {e}");
                }
            }

            // 文本未命中时才尝试图片；落盘在独立线程执行，避免阻塞监听循环
            if !handled {
                match board.get_image() {
                    Ok(img_data) => {
                        let fp = image_fingerprint(&img_data);
                        if is_duplicate_and_mark(&fp) {
                            // 同一张图，静默跳过
                        } else {
                            CHANGE_SEQUENCE.fetch_add(1, Ordering::SeqCst);
                            let width = img_data.width;
                            let height = img_data.height;
                            let bytes = img_data.bytes.to_vec();
                            let src = source_app.clone();
                            thread::spawn(move || {
                                let img = arboard::ImageData {
                                    width,
                                    height,
                                    bytes: std::borrow::Cow::Owned(bytes),
                                };
                                match save_image_to_disk(&img) {
                                    Ok(path) => {
                                        debug!(
                                            "[clipboard] 检测到新图片 ({}x{}, 来源: {:?}) -> {}",
                                            width, height, src, path
                                        );
                                        if let Some(entry) =
                                            add_entry(&path, "image", src.as_deref())
                                        {
                                            emit_clipboard_change(&entry);
                                        }
                                    }
                                    Err(e) => {
                                        warn!("[clipboard] 保存图片失败: {e}");
                                    }
                                }
                            });
                        }
                    }
                    Err(arboard::Error::ContentNotAvailable) => {}
                    Err(e) => {
                        warn!("[clipboard] 读取图片失败: {e}");
                    }
                }
            }

            thread::sleep(Duration::from_millis(poll_interval_ms));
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

fn history_limit_setting() -> i64 {
    crate::services::settings_service::get_setting("clipboard_limit")
        .and_then(|v| v.parse::<i64>().ok())
        .filter(|n| *n > 0)
        .unwrap_or(100)
}

/// 删除 FTS5 索引条目
fn delete_fts_entry(id: i64) {
    let _ = database::execute("DELETE FROM clipboard_fts WHERE rowid = ?1", &[&id]);
}

/// 批量删除 FTS5 索引条目
fn delete_fts_entries(ids: &[i64]) {
    for id in ids {
        delete_fts_entry(*id);
    }
}

/// 将用户查询格式化为 FTS5 MATCH 表达式（前缀匹配）
fn format_fts_query(query: &str) -> String {
    query
        .split_whitespace()
        .filter(|t| !t.is_empty())
        .map(|token| {
            let escaped = token.replace('"', "\"\"");
            format!("\"{escaped}\"*")
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// 清理策略：count=按数量 / days=保留近 30 天
fn retention_mode() -> String {
    crate::services::settings_service::get_setting("clipboard_retention")
        .unwrap_or_else(|| "count".into())
}

/// 按策略清理历史（置顶与收藏保留）
fn enforce_history_policy() {
    if retention_mode() == "days" {
        enforce_days_retention(30);
    } else {
        enforce_history_limit();
    }
}

/// 删除超过 N 天的非置顶/非收藏条目
fn enforce_days_retention(days: i64) {
    let doomed: Vec<(i64, String, String)> = database::query(
        "SELECT id, content, content_type FROM clipboard_history
         WHERE is_pinned = 0 AND is_favorited = 0
           AND created_at < datetime('now', ?1)
         ORDER BY created_at ASC",
        &[&format!("-{days} days")],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )
    .unwrap_or_default();

    if doomed.is_empty() {
        return;
    }

    let ids: Vec<i64> = doomed.iter().map(|(id, _, _)| *id).collect();
    delete_fts_entries(&ids);

    let _ = database::execute(
        "DELETE FROM clipboard_history
         WHERE is_pinned = 0 AND is_favorited = 0
           AND created_at < datetime('now', ?1)",
        &[&format!("-{days} days")],
    );

    for (_, content, ctype) in doomed {
        if ctype == "image" {
            maybe_delete_image_file(&content);
        }
    }
}

fn enforce_history_limit() {
    let limit = history_limit_setting();
    let count: i64 = database::query_single("SELECT COUNT(*) FROM clipboard_history", &[], |row| {
        row.get(0)
    })
    .ok()
    .flatten()
    .unwrap_or(0);
    if count <= limit {
        return;
    }
    let to_delete = count - limit;

    // 先取出将被删除的图片路径，再删库并清理文件
    let doomed: Vec<(i64, String, String)> = database::query(
        "SELECT id, content, content_type FROM clipboard_history
         WHERE is_pinned = 0 AND is_favorited = 0
         ORDER BY created_at ASC
         LIMIT ?1",
        &[&to_delete],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )
    .unwrap_or_default();

    let ids: Vec<i64> = doomed.iter().map(|(id, _, _)| *id).collect();
    delete_fts_entries(&ids);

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

    for (_, content, ctype) in doomed {
        if ctype == "image" {
            maybe_delete_image_file(&content);
        }
    }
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

/// 添加剪贴板条目；若已有相同内容则更新时间并置顶；成功返回条目
pub fn add_entry(
    content: &str,
    content_type: &str,
    source_app: Option<&str>,
) -> Option<ClipboardEntry> {
    if content_type == "text" && content.chars().count() > MAX_TEXT_CHARS {
        warn!(
            "[clipboard] 文本过长已拒绝: {} chars",
            content.chars().count()
        );
        return None;
    }

    // 1. 查重：若历史中已存在相同内容与类型，刷新时间戳并更新来源，避免冗余重复记录
    let existing: Option<i64> = database::query_single(
        "SELECT id FROM clipboard_history WHERE content = ?1 AND content_type = ?2 LIMIT 1",
        &[&content, &content_type],
        |row| row.get(0),
    )
    .unwrap_or(None);

    if let Some(id) = existing {
        let _ = database::execute(
            "UPDATE clipboard_history
             SET created_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
                 source_app = COALESCE(?2, source_app)
             WHERE id = ?1",
            &[&id, &source_app],
        );

        enforce_history_policy();

        return database::query_single(
            "SELECT id, content, content_type, source_app, is_pinned, is_favorited, created_at
             FROM clipboard_history
             WHERE id = ?1",
            &[&id],
            map_clipboard_row,
        )
        .ok()
        .flatten();
    }

    // 2. 新条目：在同一事务内插入并取回自增 ID（避免并发写入时按 id DESC 取到他人记录）
    let is_text = content_type == "text";
    let inserted_id = database::with_transaction(|tx| {
        tx.execute(
            "INSERT INTO clipboard_history (content, content_type, source_app, created_at)
             VALUES (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))",
            rusqlite::params![content, content_type, source_app],
        )?;
        let id = tx.last_insert_rowid();
        // 文本条目同步写入 FTS5 索引（仅新记录，不做历史数据回填）
        if is_text {
            tx.execute(
                "INSERT INTO clipboard_fts(rowid, content) VALUES (?1, ?2)",
                rusqlite::params![id, content],
            )?;
        }
        Ok(id)
    });
    let id = match inserted_id {
        Ok(id) => id,
        Err(e) => {
            warn!("[clipboard] 写入剪贴板历史失败: {e}");
            return None;
        }
    };

    enforce_history_policy();

    database::query_single(
        "SELECT id, content, content_type, source_app, is_pinned, is_favorited, created_at
         FROM clipboard_history
         WHERE id = ?1",
        &[&id],
        map_clipboard_row,
    )
    .ok()
    .flatten()
}

/// 删除指定剪贴板条目（同步清理落盘图片）
pub fn delete_entry(id: i64) {
    if let Some((content, ctype)) = database::query_single(
        "SELECT content, content_type FROM clipboard_history WHERE id = ?1",
        &[&id],
        |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
    )
    .ok()
    .flatten()
    {
        if ctype == "image" {
            maybe_delete_image_file(&content);
        }
    }
    let _ = database::execute("DELETE FROM clipboard_history WHERE id = ?1", &[&id]);
    delete_fts_entry(id);
}

/// 清空剪贴板历史（保留置顶和收藏项）
pub fn clear_history() {
    let doomed_ids: Vec<i64> = database::query(
        "SELECT id FROM clipboard_history
         WHERE is_pinned = 0 AND is_favorited = 0",
        &[],
        |row| row.get(0),
    )
    .unwrap_or_default();

    let doomed: Vec<String> = database::query(
        "SELECT content FROM clipboard_history
         WHERE is_pinned = 0 AND is_favorited = 0 AND content_type = 'image'",
        &[],
        |row| row.get(0),
    )
    .unwrap_or_default();

    delete_fts_entries(&doomed_ids);

    let _ = database::execute(
        "DELETE FROM clipboard_history WHERE is_pinned = 0 AND is_favorited = 0",
        &[],
    );

    for path in doomed {
        maybe_delete_image_file(&path);
    }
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

/// 搜索剪贴板历史（FTS5 全文检索，跳过图片）
pub fn search_history(query: &str, limit: i64) -> Vec<ClipboardEntry> {
    if query.trim().is_empty() {
        return get_history(limit, None);
    }

    let fts_query = format_fts_query(query.trim());
    if fts_query.is_empty() {
        return get_history(limit, None);
    }

    database::query(
        "SELECT ch.id, ch.content, ch.content_type, ch.source_app, ch.is_pinned, ch.is_favorited, ch.created_at
         FROM clipboard_history ch
         JOIN clipboard_fts cf ON ch.id = cf.rowid
         WHERE cf MATCH ?1 AND ch.content_type != 'image'
         ORDER BY ch.is_pinned DESC, ch.created_at DESC
         LIMIT ?2",
        &[&fts_query.as_str(), &limit],
        map_clipboard_row,
    )
    .unwrap_or_default()
}

/// 将历史中的图片文件写回系统剪贴板
pub fn write_image_file_to_clipboard(path: &str) -> AppResult<()> {
    use image::GenericImageView;

    let img = image::open(path).map_err(|e| format!("读取图片失败: {e}"))?;
    let (w, h) = img.dimensions();
    let rgba = img.to_rgba8();
    let mut board = arboard::Clipboard::new().map_err(|e| format!("剪贴板初始化失败: {e}"))?;
    let data = arboard::ImageData {
        width: w as usize,
        height: h as usize,
        bytes: std::borrow::Cow::Borrowed(rgba.as_raw()),
    };
    board
        .set_image(data)
        .map_err(|e| format!("写入图片到剪贴板失败: {e}"))?;
    Ok(())
}

fn map_clipboard_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ClipboardEntry> {
    let raw_time: String = row.get(6)?;
    // 规范化时间字符串为标准 ISO 8601 UTC（兼容旧 SQLite 'YYYY-MM-DD HH:mm:ss' 格式）
    let created_at = if raw_time.contains(' ') {
        let mut s = raw_time.replace(' ', "T");
        if !s.ends_with('Z') {
            s.push('Z');
        }
        s
    } else if !raw_time.ends_with('Z') && raw_time.contains('T') {
        format!("{raw_time}Z")
    } else {
        raw_time
    };

    Ok(ClipboardEntry {
        id: row.get(0)?,
        content: row.get(1)?,
        content_type: row.get(2)?,
        source_app: row.get(3)?,
        is_pinned: row.get::<_, i64>(4)? != 0,
        is_favorited: row.get::<_, i64>(5)? != 0,
        created_at,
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
    fn test_duplicate_recopy_bumps_to_top() {
        setup();
        let unique = format!(
            "recopy test {}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        let e1 = add_entry(&unique, "text", Some("Chrome")).expect("初次添加成功");
        assert_eq!(e1.source_app.as_deref(), Some("Chrome"));

        // 再次复制相同文本，不增加新行，而是更新现有行并置顶
        let e2 = add_entry(&unique, "text", Some("VSCode")).expect("再次复制成功");
        assert_eq!(e1.id, e2.id);
        assert_eq!(e2.source_app.as_deref(), Some("VSCode"));

        // 数据库中不应存在重复条目
        let count: i64 = database::query_single(
            "SELECT COUNT(*) FROM clipboard_history WHERE content = ?1",
            &[&unique],
            |row| row.get(0),
        )
        .unwrap()
        .unwrap();
        assert_eq!(count, 1);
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
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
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

    #[test]
    fn test_fingerprint_stable() {
        let bytes = vec![1u8, 2, 3, 4, 5, 6, 7, 8];
        let img = arboard::ImageData {
            width: 2,
            height: 1,
            bytes: std::borrow::Cow::Owned(bytes.clone()),
        };
        let a = image_fingerprint(&img);
        let img2 = arboard::ImageData {
            width: 2,
            height: 1,
            bytes: std::borrow::Cow::Owned(bytes),
        };
        let b = image_fingerprint(&img2);
        assert_eq!(a, b);
        assert!(a.starts_with("img:2x1:"));
    }

    #[test]
    fn test_hash_fingerprint_stable() {
        let a = hash_fingerprint("hello");
        let b = hash_fingerprint("hello");
        assert_eq!(a, b);
        assert_ne!(hash_fingerprint("hello"), hash_fingerprint("world"));
    }

    #[test]
    fn test_duplicate_mark() {
        let fp = "test-fp-unique-xyz";
        // 重置
        *last_fingerprint().lock_or_recover() = String::new();
        assert!(!is_duplicate_and_mark(fp));
        assert!(is_duplicate_and_mark(fp));
    }
}
