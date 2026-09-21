// @author ixxxxoooo
//! 截图工具 API — 区域 / 窗口 / 全屏截图（遮罩内原地标注）、截图历史与图片工具。
//!
//! 交互流程（对齐 jietu inline 模式）：冻结多屏静帧 → 框选 / 选窗 / 全屏定位 →
//! 原地标注（工具栏贴选区下方）→ 确认后立即复制并交付左下角浮窗卡片。
//! 卡片默认存活 30s，点卡片回到原地编辑，只有关闭按钮与计时到点会收掉它。

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::Emitter;

use crate::commands::db::{db_get_sync, db_list_sync, db_put_sync, db_remove_sync};
use crate::services::permission_guard::require_permission;
use crate::services::screenshot_capture::{self, CaptureMode, OverlayAction};

/// 插件 ID
const PLUGIN_ID: &str = "screenshot";

/// 历史记录键前缀
const HISTORY_PREFIX: &str = "history:";

/// 截图完成后行为（插件设置 `after_capture`）
const AFTER_CAPTURE_KEY: &str = "after_capture";

/// 缩略图最大边长（像素）
const THUMBNAIL_MAX_SIZE: u32 = 200;

/// 截图会话标识前缀
const SESSION_PREFIX: &str = "screenshot-session-";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum AfterCaptureMode {
    /// 立即复制 + 左下角浮窗卡片（默认）
    Overlay,
    /// 仅立即复制，不弹 UI
    Clipboard,
}

fn parse_after_capture_mode(raw: Option<&str>) -> AfterCaptureMode {
    match raw {
        Some("clipboard") => AfterCaptureMode::Clipboard,
        _ => AfterCaptureMode::Overlay,
    }
}

fn load_after_capture_mode() -> AfterCaptureMode {
    let raw = db_get_sync(None, PLUGIN_ID.to_string(), AFTER_CAPTURE_KEY.to_string())
        .ok()
        .flatten();
    parse_after_capture_mode(raw.as_deref())
}

/// 截图结果（含文件路径与原始尺寸；可选内容锚点供浮窗动画使用）
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct CaptureResult {
    pub path: String,
    pub width: u32,
    pub height: u32,
    /// Cocoa 屏幕坐标：内容左下角 X（点）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin_x: Option<f64>,
    /// Cocoa 屏幕坐标：内容左下角 Y（点）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin_y: Option<f64>,
    /// 内容宽度（点）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin_w: Option<f64>,
    /// 内容高度（点）
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin_h: Option<f64>,
}

/// 截图历史记录
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ScreenshotRecord {
    pub id: String,
    pub path: String,
    /// base64 缩略图（不含 data URL 前缀）
    pub thumbnail: String,
    pub width: u32,
    pub height: u32,
    pub created_at: String,
}

/// 获取截图存储目录 `~/.fasty/screenshots/`
fn screenshot_dir() -> Result<PathBuf, String> {
    let home = dirs::home_dir().ok_or("无法获取用户主目录")?;
    Ok(home.join(".fasty/screenshots"))
}

/// 确保截图目录存在
fn ensure_screenshot_dir() -> Result<PathBuf, String> {
    let dir = screenshot_dir()?;
    fs::create_dir_all(&dir).map_err(|e| format!("创建截图目录失败: {e}"))?;
    Ok(dir)
}

/// 生成带时间戳的截图文件路径
fn new_screenshot_path() -> Result<PathBuf, String> {
    let dir = ensure_screenshot_dir()?;
    Ok(screenshot_capture::unique_image_path(&dir))
}

/// 从 base64 字符串中提取纯 payload（去掉 data URL 前缀）
fn extract_base64_payload(data: &str) -> &str {
    let trimmed = data.trim();
    if let Some(idx) = trimmed.find(',') {
        if trimmed.starts_with("data:") {
            return &trimmed[idx + 1..];
        }
    }
    trimmed
}

/// 生成缩略图（base64 PNG）与图片尺寸
fn encode_thumbnail(path: &str) -> Result<(String, u32, u32), String> {
    let img = image::open(path).map_err(|e| format!("读取图片失败: {e}"))?;
    let width = img.width();
    let height = img.height();
    let thumb = img.thumbnail(THUMBNAIL_MAX_SIZE, THUMBNAIL_MAX_SIZE);
    let mut png_bytes = Vec::new();
    let mut cursor = std::io::Cursor::new(&mut png_bytes);
    thumb
        .write_to(&mut cursor, image::ImageFormat::Png)
        .map_err(|e| format!("缩略图编码失败: {e}"))?;
    let thumbnail = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
    Ok((thumbnail, width, height))
}

/// 将 RGBA 像素数据写入系统剪贴板
fn copy_rgba_to_clipboard(width: u32, height: u32, bytes: Vec<u8>) -> Result<(), String> {
    let img_data = arboard::ImageData {
        width: width as usize,
        height: height as usize,
        bytes: Cow::from(bytes),
    };

    let mut board = arboard::Clipboard::new().map_err(|e| format!("剪贴板初始化失败: {e}"))?;
    board
        .set_image(img_data)
        .map_err(|e| format!("写入剪贴板失败: {e}"))?;

    Ok(())
}

/// 捕获成功后立即写入剪贴板（不依赖历史队列）。
pub(crate) fn copy_capture_file_to_clipboard(path: &str) -> Result<(), String> {
    let img = image::open(path).map_err(|e| format!("读取图片失败: {e}"))?;
    let width = img.width();
    let height = img.height();
    copy_rgba_to_clipboard(width, height, img.to_rgba8().into_raw())?;
    log::info!("截图已立即复制到系统剪贴板: {path}");
    Ok(())
}

/// 截图完成后写入历史记录
fn save_history_record(path: &str) -> Result<(u32, u32), String> {
    let (thumbnail, width, height) = encode_thumbnail(path)?;
    let id = uuid::Uuid::new_v4().to_string();
    let created_at = chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f").to_string();

    let record = ScreenshotRecord {
        id: id.clone(),
        path: path.to_string(),
        thumbnail,
        width,
        height,
        created_at,
    };

    let value = serde_json::to_string(&record).map_err(|e| format!("序列化历史记录失败: {e}"))?;
    db_put_sync(
        None, // 内部系统调用
        PLUGIN_ID.to_string(),
        format!("{HISTORY_PREFIX}{id}"),
        value,
    )?;
    Ok((width, height))
}

/// 有界串行队列避免连续截图并行解码多张大图，失败不阻塞截图展示。
fn queue_history(app: tauri::AppHandle, path: String) {
    type HistoryJob = (tauri::AppHandle, String);
    static QUEUE: std::sync::OnceLock<std::sync::mpsc::SyncSender<HistoryJob>> =
        std::sync::OnceLock::new();
    let queue = QUEUE.get_or_init(|| {
        let (sender, receiver) = std::sync::mpsc::sync_channel::<HistoryJob>(8);
        std::thread::spawn(move || {
            for (app, path) in receiver {
                match save_history_record(&path) {
                    Ok(_) => {
                        let _ = app.emit("screenshot-history-updated", ());
                    }
                    Err(error) => log::warn!("Screenshot history failed: {error}"),
                }
            }
        });
        sender
    });
    if queue.try_send((app, path)).is_err() {
        log::warn!("Screenshot history queue is full; captured file remains available");
    }
}

/// 图片被原地编辑后刷新历史缩略图（按路径找回记录）。
pub(crate) fn refresh_history_for_path(app: &tauri::AppHandle, path: &str) {
    let items = db_list_sync(
        None, // 内部系统调用
        PLUGIN_ID.to_string(),
        Some(HISTORY_PREFIX.to_string()),
    )
    .unwrap_or_default();
    let mut updated = false;
    for item in items {
        let Ok(mut record) = serde_json::from_str::<ScreenshotRecord>(&item.value) else {
            continue;
        };
        if record.path != path {
            continue;
        }
        match encode_thumbnail(path) {
            Ok((thumbnail, width, height)) => {
                record.thumbnail = thumbnail;
                record.width = width;
                record.height = height;
                match serde_json::to_string(&record)
                    .map_err(|e| e.to_string())
                    .and_then(|value| {
                        db_put_sync(None, PLUGIN_ID.to_string(), item.key.clone(), value)
                    }) {
                    Ok(()) => updated = true,
                    Err(error) => log::warn!("刷新截图历史缩略图失败: {error}"),
                }
            }
            Err(error) => log::warn!("重建缩略图失败: {error}"),
        }
    }
    if updated {
        let _ = app.emit("screenshot-history-updated", ());
    }
}

/// 注册会话的遮罩动作（工具栏「钉在桌面」/「保存」）由 Rust 侧收口。
pub(crate) fn register_session_actions(app: &tauri::AppHandle, session_id: &str) {
    let app_handle = app.clone();
    screenshot_capture::set_action_sink(
        session_id,
        Box::new(move |action: OverlayAction| match action {
            OverlayAction::Pin(path) => {
                let app = app_handle.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) =
                        crate::commands::image_pin::open_image_pin_standalone(app, path.clone()).await
                    {
                        log::warn!("截图钉图失败: {error}");
                    }
                });
            }
            OverlayAction::Saved(path) => log::info!("截图另存为: {path}"),
        }),
    );
}

/// 按用户设置呈现截图结果（始终先复制，再决定是否弹浮窗卡片）。
async fn present_capture(
    app: &tauri::AppHandle,
    captured: &screenshot_capture::CapturedImage,
    width: u32,
    height: u32,
    show_card: bool,
) {
    let path = captured.path.to_string_lossy().into_owned();
    if let Err(e) = copy_capture_file_to_clipboard(&path) {
        log::warn!("立即复制截图失败: {e}");
    }

    if !show_card {
        log::info!("截图后行为=仅复制，跳过浮窗卡片");
        return;
    }

    let anchor = captured.anchor;
    if let Err(e) = crate::commands::screenshot_overlay::show_screenshot_overlay(
        app,
        &path,
        width,
        height,
        anchor.map(|a| a.x),
        anchor.map(|a| a.y),
        anchor.map(|a| a.width),
        anchor.map(|a| a.height),
        captured.session_id.as_deref(),
    )
    .await
    {
        log::warn!("展示截图浮窗失败: {e}");
    }
}

/// 系统捕获完成即返回；`present` 时按设置立即复制并展示浮窗卡片。
async fn capture_and_record(
    app: tauri::AppHandle,
    mode: CaptureMode,
    present: bool,
) -> Result<CaptureResult, String> {
    // 只有要交付浮窗卡片时才建会话（卡片关闭会释放，仅复制模式不占内存）
    let show_card = present && load_after_capture_mode() == AfterCaptureMode::Overlay;
    let session_id = show_card.then(|| format!("{SESSION_PREFIX}{}", uuid::Uuid::new_v4()));
    if let Some(id) = session_id.as_deref() {
        register_session_actions(&app, id);
    }

    let captured = match screenshot_capture::capture(mode, new_screenshot_path()?, session_id.clone())
        .await
    {
        Ok(captured) => captured,
        Err(error) => {
            if let Some(id) = session_id.as_deref() {
                screenshot_capture::clear_action_sink(id);
            }
            return Err(error);
        }
    };

    let path_str = captured.path.to_string_lossy().into_owned();
    let (width, height) = image::image_dimensions(&captured.path).map_err(|e| e.to_string())?;

    if present {
        present_capture(&app, &captured, width, height, show_card).await;
    }

    queue_history(app, path_str.clone());

    Ok(CaptureResult {
        path: path_str,
        width,
        height,
        origin_x: captured.anchor.map(|a| a.x),
        origin_y: captured.anchor.map(|a| a.y),
        origin_w: captured.anchor.map(|a| a.width),
        origin_h: captured.anchor.map(|a| a.height),
    })
}

#[tauri::command]
pub async fn capture_area(
    app: tauri::AppHandle,
    plugin_id: Option<String>,
    present: Option<bool>,
) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    capture_and_record(app, CaptureMode::Area, present.unwrap_or(false)).await
}

#[tauri::command]
pub async fn capture_fullscreen(
    app: tauri::AppHandle,
    plugin_id: Option<String>,
    present: Option<bool>,
) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    capture_and_record(app, CaptureMode::Fullscreen, present.unwrap_or(false)).await
}

#[tauri::command]
pub async fn capture_window(
    app: tauri::AppHandle,
    plugin_id: Option<String>,
    present: Option<bool>,
) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    capture_and_record(app, CaptureMode::Window, present.unwrap_or(false)).await
}

/// 原地标注时画面在屏幕上的位置（Cocoa 点）：钉图重编辑据此原位铺开遮罩。
#[derive(Debug, Deserialize, Clone, Copy)]
pub struct AnnotateAnchor {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl AnnotateAnchor {
    /// 尺寸非法（NaN / 过小）时视为没有锚点。
    fn into_content_anchor(self) -> Option<crate::services::content_geometry::ContentAnchor> {
        if !self.x.is_finite() || !self.y.is_finite() {
            return None;
        }
        if !self.width.is_finite() || !self.height.is_finite() {
            return None;
        }
        if self.width < 1.0 || self.height < 1.0 {
            return None;
        }
        Some(crate::services::content_geometry::ContentAnchor {
            x: self.x,
            y: self.y,
            width: self.width,
            height: self.height,
        })
    }
}

/// 对已有截图 / 钉图做原地标注（历史记录重编辑）。
///
/// 返回 `Some(path)` 表示已确认并写出产物；`None` 表示用户取消。
#[tauri::command]
pub async fn annotate_screenshot_image(
    app: tauri::AppHandle,
    plugin_id: Option<String>,
    path: String,
    output_path: Option<String>,
    anchor: Option<AnnotateAnchor>,
) -> Result<Option<String>, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    if !Path::new(&path).is_file() {
        return Err("图片文件不存在 / Image file not found".into());
    }
    let input = PathBuf::from(&path);
    let output = output_path.map(PathBuf::from).unwrap_or_else(|| input.clone());
    let identifier = format!("{SESSION_PREFIX}annotate-{}", uuid::Uuid::new_v4());
    register_session_actions(&app, &identifier);

    let result = screenshot_capture::annotate_file(
        &input,
        &output,
        &identifier,
        anchor.and_then(|a| a.into_content_anchor()),
    )
    .await;
    screenshot_capture::clear_action_sink(&identifier);

    match result {
        Ok(Some(produced)) => {
            let produced_str = produced.to_string_lossy().into_owned();
            if let Err(error) = copy_capture_file_to_clipboard(&produced_str) {
                log::warn!("标注后复制剪贴板失败: {error}");
            }
            refresh_history_for_path(&app, &produced_str);
            Ok(Some(produced_str))
        }
        Ok(None) => Ok(None),
        Err(error) => Err(error),
    }
}

/// 获取指定图片的原始宽高 (width, height)
#[tauri::command]
pub fn get_image_dimensions(path: String) -> Result<(u32, u32), String> {
    image::image_dimensions(&path).map_err(|e| format!("获取图片尺寸失败: {e}"))
}

/// 读取截图文件并返回 base64 数据 URL
///
/// @param path 文件路径
/// @returns `data:image/png;base64,...` 格式字符串
#[tauri::command]
pub fn read_image_as_base64(path: String) -> Result<String, String> {
    let bytes = fs::read(&path).map_err(|e| format!("读取文件失败: {e}"))?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(format!("data:image/png;base64,{b64}"))
}

/// 保存 base64 图片数据到文件
///
/// @param data 不含前缀或含 data URL 前缀的 base64 数据
/// @param path 目标文件路径
/// @returns 保存后的文件路径
#[tauri::command]
pub fn save_base64_image(data: String, path: String) -> Result<String, String> {
    let b64 = extract_base64_payload(&data);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| format!("Base64 解码失败: {e}"))?;

    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }

    fs::write(&path, &bytes).map_err(|e| format!("写入文件失败: {e}"))?;
    Ok(path)
}

/// 将 base64 图片数据写入剪贴板
///
/// @param data 不含前缀或含 data URL 前缀的 base64 数据
#[tauri::command]
pub fn copy_image_to_clipboard(data: String) -> Result<(), String> {
    let b64 = extract_base64_payload(&data);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| format!("Base64 解码失败: {e}"))?;

    let img = image::load_from_memory(&bytes).map_err(|e| format!("解析图片失败: {e}"))?;
    let rgba = img.to_rgba8();
    let (width, height) = rgba.dimensions();
    copy_rgba_to_clipboard(width, height, rgba.into_raw())
}

/// 获取截图历史记录（从 plugin_data 读取）
///
/// @param limit 最大条数，默认 50
/// @returns 按创建时间倒序排列的历史记录
#[tauri::command]
pub fn get_screenshot_history(limit: Option<usize>) -> Vec<ScreenshotRecord> {
    let max = limit.unwrap_or(50);
    let items = db_list_sync(
        None, // 内部系统调用
        PLUGIN_ID.to_string(),
        Some(HISTORY_PREFIX.to_string()),
    )
    .unwrap_or_default();

    let mut records: Vec<ScreenshotRecord> = items
        .into_iter()
        .filter_map(|item| serde_json::from_str(&item.value).ok())
        .collect();

    records.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    records.truncate(max);
    records
}

/// 判断历史记录是否已超出保留天数（`created_at` 形如 `2026-09-22 10:00:00.123`）。
fn is_history_expired(created_at: &str, days: u32, now: chrono::DateTime<chrono::Local>) -> bool {
    let Ok(created) = chrono::NaiveDateTime::parse_from_str(created_at, "%Y-%m-%d %H:%M:%S%.3f")
    else {
        // 时间戳解析不了就当作不过期，避免误删用户数据
        return false;
    };
    let cutoff = now.naive_local() - chrono::Duration::days(days as i64);
    created < cutoff
}

/// 按保留天数清理截图历史（删记录同时删文件）
///
/// @param days 保留天数；<= 0 表示不清理
/// @returns 清理掉的记录数
#[tauri::command]
pub fn prune_screenshot_history(days: u32) -> Result<usize, String> {
    if days == 0 {
        return Ok(0);
    }
    let items = db_list_sync(
        None, // 内部系统调用
        PLUGIN_ID.to_string(),
        Some(HISTORY_PREFIX.to_string()),
    )
    .unwrap_or_default();
    let now = chrono::Local::now();
    let mut removed = 0usize;
    for item in items {
        let Ok(record) = serde_json::from_str::<ScreenshotRecord>(&item.value) else {
            continue;
        };
        if !is_history_expired(&record.created_at, days, now) {
            continue;
        }
        if Path::new(&record.path).exists() {
            let _ = fs::remove_file(&record.path);
        }
        match db_remove_sync(None, PLUGIN_ID.to_string(), item.key) {
            Ok(()) => removed += 1,
            Err(error) => log::warn!("清理过期截图失败: {error}"),
        }
    }
    if removed > 0 {
        log::info!("按保留 {days} 天清理截图历史 {removed} 条");
    }
    Ok(removed)
}

/// 删除截图历史记录
///
/// @param id 记录 ID
#[tauri::command]
pub fn delete_screenshot(id: String) -> Result<(), String> {
    let key = format!("{HISTORY_PREFIX}{id}");
    let items = db_list_sync(
        None, // 内部系统调用
        PLUGIN_ID.to_string(),
        Some(HISTORY_PREFIX.to_string()),
    )
    .unwrap_or_default();

    if let Some(item) = items.into_iter().find(|i| i.key == key) {
        if let Ok(record) = serde_json::from_str::<ScreenshotRecord>(&item.value) {
            if Path::new(&record.path).exists() {
                let _ = fs::remove_file(&record.path);
            }
        }
    }

    db_remove_sync(None, PLUGIN_ID.to_string(), key)
}

#[cfg(test)]
mod tests {
    use super::{extract_base64_payload, parse_after_capture_mode, AfterCaptureMode};

    #[test]
    fn after_capture_defaults_to_overlay() {
        assert_eq!(parse_after_capture_mode(None), AfterCaptureMode::Overlay);
        assert_eq!(
            parse_after_capture_mode(Some("unknown")),
            AfterCaptureMode::Overlay
        );
        assert_eq!(
            parse_after_capture_mode(Some("overlay")),
            AfterCaptureMode::Overlay
        );
    }

    #[test]
    fn after_capture_parses_clipboard() {
        assert_eq!(
            parse_after_capture_mode(Some("clipboard")),
            AfterCaptureMode::Clipboard
        );
    }

    #[test]
    fn history_expiry_uses_created_at() {
        use super::is_history_expired;
        let now = chrono::Local::now();
        let fresh = (now - chrono::Duration::days(2))
            .format("%Y-%m-%d %H:%M:%S%.3f")
            .to_string();
        let stale = (now - chrono::Duration::days(40))
            .format("%Y-%m-%d %H:%M:%S%.3f")
            .to_string();
        assert!(!is_history_expired(&fresh, 30, now));
        assert!(is_history_expired(&stale, 30, now));
        // 解析不了的旧格式不删，避免误伤
        assert!(!is_history_expired("not-a-date", 30, now));
    }

    #[test]
    fn annotate_anchor_rejects_invalid_geometry() {
        use super::AnnotateAnchor;
        let good = AnnotateAnchor { x: 10.0, y: 20.0, width: 100.0, height: 50.0 };
        assert!(good.into_content_anchor().is_some());
        let tiny = AnnotateAnchor { x: 10.0, y: 20.0, width: 0.5, height: 50.0 };
        assert!(tiny.into_content_anchor().is_none());
        let nan = AnnotateAnchor { x: f64::NAN, y: 20.0, width: 100.0, height: 50.0 };
        assert!(nan.into_content_anchor().is_none());
    }

    #[test]
    fn base64_payload_strips_data_url() {
        assert_eq!(extract_base64_payload("data:image/png;base64,AAAA"), "AAAA");
        assert_eq!(extract_base64_payload("  AAAA  "), "AAAA");
    }
}
