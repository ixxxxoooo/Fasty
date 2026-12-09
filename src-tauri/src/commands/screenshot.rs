// @author ixxxxoooo
//! 截图工具 API — 区域截图、窗口截图、全屏截图、保存截图

use crate::app::window::point_in_monitor;
use crate::services::permission_guard::require_permission;
use tauri::{Manager, Emitter};
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::fs;
use std::path::{Path, PathBuf};
use crate::services::screenshot_capture::{self, CaptureMode};

use crate::commands::db::{db_get_sync, db_list_sync, db_put_sync, db_remove_sync};

/// 插件 ID
const PLUGIN_ID: &str = "screenshot";

/// 历史记录键前缀
const HISTORY_PREFIX: &str = "history:";

/// 截图完成后行为（插件设置 `after_capture`）
const AFTER_CAPTURE_KEY: &str = "after_capture";

/// 打开编辑器时的窗口位置（插件设置 `editor_placement`）
const EDITOR_PLACEMENT_KEY: &str = "editor_placement";

/// 缩略图最大边长（像素）
const THUMBNAIL_MAX_SIZE: u32 = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum AfterCaptureMode {
    /// 立即复制 + 右下角 Quick Access 浮层（默认）
    Overlay,
    /// 立即复制 + 打开编辑器
    Editor,
    /// 仅立即复制，不弹 UI
    Clipboard,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum EditorPlacement {
    /// 屏幕居中（默认）
    Center,
    /// 叠在截图内容锚点上
    InPlace,
}

fn parse_after_capture_mode(raw: Option<&str>) -> AfterCaptureMode {
    match raw {
        Some("editor") => AfterCaptureMode::Editor,
        Some("clipboard") => AfterCaptureMode::Clipboard,
        _ => AfterCaptureMode::Overlay,
    }
}

fn parse_editor_placement(raw: Option<&str>) -> EditorPlacement {
    match raw {
        Some("inplace") => EditorPlacement::InPlace,
        _ => EditorPlacement::Center,
    }
}

fn load_after_capture_mode() -> AfterCaptureMode {
    let raw = db_get_sync(None, PLUGIN_ID.to_string(), AFTER_CAPTURE_KEY.to_string())
        .ok()
        .flatten();
    parse_after_capture_mode(raw.as_deref())
}

fn load_editor_placement() -> EditorPlacement {
    let raw = db_get_sync(None, PLUGIN_ID.to_string(), EDITOR_PLACEMENT_KEY.to_string())
        .ok()
        .flatten();
    parse_editor_placement(raw.as_deref())
}

/// 供浮层动画读取：`center` / `inplace`
pub fn editor_placement_for_overlay() -> &'static str {
    match load_editor_placement() {
        EditorPlacement::InPlace => "inplace",
        EditorPlacement::Center => "center",
    }
}

fn content_anchor_from_capture(
    captured: &screenshot_capture::CapturedImage,
) -> Option<crate::services::editor_geometry::ContentAnchor> {
    match (
        captured.anchor.map(|a| a.x),
        captured.anchor.map(|a| a.y),
        captured.anchor.map(|a| a.width),
        captured.anchor.map(|a| a.height),
    ) {
        (Some(x), Some(y), Some(w), Some(h)) if w >= 1.0 && h >= 1.0 => {
            Some(crate::services::editor_geometry::ContentAnchor {
                x,
                y,
                width: w,
                height: h,
            })
        }
        _ => None,
    }
}

/// 按「编辑器位置」设置决定是否使用内容锚点；居中时返回 None。
pub fn resolve_editor_anchor(
    candidate: Option<crate::services::editor_geometry::ContentAnchor>,
) -> Option<crate::services::editor_geometry::ContentAnchor> {
    match load_editor_placement() {
        EditorPlacement::Center => None,
        EditorPlacement::InPlace => candidate,
    }
}

/// 按用户设置呈现截图结果（始终先尝试复制）。
async fn present_capture(
    app: &tauri::AppHandle,
    path: &str,
    width: u32,
    height: u32,
    captured: &screenshot_capture::CapturedImage,
) {
    if let Err(e) = copy_capture_file_to_clipboard(path) {
        log::warn!("立即复制截图失败: {e}");
    }

    let mode = load_after_capture_mode();
    let anchor = resolve_editor_anchor(content_anchor_from_capture(captured));
    match mode {
        AfterCaptureMode::Clipboard => {
            log::info!("截图后行为=仅复制，跳过浮层/编辑器");
        }
        AfterCaptureMode::Editor => {
            if let Err(e) = open_editor_window(app, path, width, height, anchor) {
                log::error!("打开截图编辑器失败: {e}");
            }
        }
        AfterCaptureMode::Overlay => {
            if let Err(e) = crate::commands::screenshot_overlay::show_screenshot_overlay(
                app,
                path,
                width,
                height,
                captured.anchor.map(|a| a.x),
                captured.anchor.map(|a| a.y),
                captured.anchor.map(|a| a.width),
                captured.anchor.map(|a| a.height),
                false,
            )
            .await
            {
                log::warn!("展示截图浮层失败，回退打开编辑器: {e}");
                if let Err(edit_err) = open_editor_window(app, path, width, height, anchor) {
                    log::error!("回退打开编辑器也失败: {edit_err}");
                }
            }
        }
    }
}

/// 截图结果（含文件路径与原始尺寸；可选内容锚点供编辑窗原位打开）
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
fn copy_capture_file_to_clipboard(path: &str) -> Result<(), String> {
    let img = image::open(path).map_err(|e| format!("读取图片失败: {e}"))?;
    let width = img.width();
    let height = img.height();
    copy_rgba_to_clipboard(width, height, img.to_rgba8().into_raw())?;
    log::info!("截图已立即复制到系统剪贴板: {path}");
    Ok(())
}

/// 截图完成后写入历史记录并返回原始尺寸（剪贴板由捕获出口立即处理）
fn save_history_record(path: &str) -> Result<(u32, u32), String> {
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

    let value =
        serde_json::to_string(&record).map_err(|e| format!("序列化历史记录失败: {e}"))?;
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
    static QUEUE: std::sync::OnceLock<std::sync::mpsc::SyncSender<HistoryJob>> = std::sync::OnceLock::new();
    let queue = QUEUE.get_or_init(|| {
        let (sender, receiver) = std::sync::mpsc::sync_channel::<HistoryJob>(8);
        std::thread::spawn(move || {
            for (app, path) in receiver {
                match save_history_record(&path) {
                    Ok(_) => { let _ = app.emit("screenshot-history-updated", ()); },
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

/// 系统捕获完成即返回；`present` 时按设置立即复制并展示浮层/编辑器。
async fn capture_and_record(
    app: tauri::AppHandle,
    mode: CaptureMode,
    present: bool,
) -> Result<CaptureResult, String> {
    let captured = screenshot_capture::capture(mode, new_screenshot_path()?).await?;
    let (width, height) = image::image_dimensions(&captured.path).map_err(|e| e.to_string())?;
    let path_str = captured.path.to_string_lossy().into_owned();

    if present {
        present_capture(&app, &path_str, width, height, &captured).await;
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

/// 打开截图编辑器窗口（唯一权威路径，供 mainHide 与插件 UI 共用）
///
/// # 参数
/// - `app`: Tauri 应用句柄
/// - `path`: 截图文件路径
/// - `width`: 图片宽度（像素）
/// - `height`: 图片高度（像素）
#[tauri::command]
pub async fn open_screenshot_editor(
    app: tauri::AppHandle,
    path: String,
    width: Option<u32>,
    height: Option<u32>,
    origin_x: Option<f64>,
    origin_y: Option<f64>,
    origin_w: Option<f64>,
    origin_h: Option<f64>,
) -> Result<String, String> {
    let anchor = match (origin_x, origin_y, origin_w, origin_h) {
        (Some(x), Some(y), Some(w), Some(h)) if w >= 1.0 && h >= 1.0 => {
            Some(crate::services::editor_geometry::ContentAnchor {
                x,
                y,
                width: w,
                height: h,
            })
        }
        _ => None,
    };
    tauri::async_runtime::spawn_blocking(move || {
        open_editor_window(&app, &path, width.unwrap_or(0), height.unwrap_or(0), anchor)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 定位光标所在的显示器（物理坐标判断，与 launcher 定位一致）
///
/// 注意：tauri 的 `monitor_from_point` 在 macOS 上接收的是逻辑点（CGDisplayBounds），
/// 而 `cursor_position` 返回物理像素，直接传入会因缩放系数导致命不中，
/// 编辑器窗口会错误地落在主屏。这里改用物理坐标遍历显示器矩形判断。
fn monitor_under_cursor(app: &tauri::AppHandle) -> Option<tauri::Monitor> {
    let monitors = app.available_monitors().ok()?;
    if monitors.is_empty() {
        return app.primary_monitor().ok().flatten();
    }
    let cursor = app.cursor_position().ok()?;
    for mon in monitors {
        let pos = mon.position();
        let size = mon.size();
        if point_in_monitor(
            cursor.x.round() as i32,
            cursor.y.round() as i32,
            pos.x,
            pos.y,
            size.width,
            size.height,
        ) {
            return Some(mon);
        }
    }
    app.primary_monitor().ok().flatten()
}

/// 内部：创建截图编辑器 WebviewWindow
///
/// `content_anchor` 为 Cocoa 屏幕坐标下的内容矩形；有值时编辑窗叠在该区域上，
/// 无值时回退为光标所在屏居中。
pub fn open_editor_window(
    app: &tauri::AppHandle,
    path: &str,
    width: u32,
    height: u32,
    content_anchor: Option<crate::services::editor_geometry::ContentAnchor>,
) -> Result<String, String> {
    open_editor_window_ex(app, path, width, height, content_anchor, false)
}

/// `from_overlay`：从 Quick Access 空格/点击进入，允许无操作时再按空格缩回浮层
pub fn open_editor_window_ex(
    app: &tauri::AppHandle,
    path: &str,
    width: u32,
    height: u32,
    content_anchor: Option<crate::services::editor_geometry::ContentAnchor>,
    from_overlay: bool,
) -> Result<String, String> {
    app.asset_protocol_scope().allow_file(path).map_err(|e| e.to_string())?;
    let label = format!(
        "screenshot-editor-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
    );
    let encoded = urlencoding::encode(path);
    let url = if from_overlay {
        format!("/#/screenshot-editor?file={encoded}&fromOverlay=1")
    } else {
        format!("/#/screenshot-editor?file={encoded}")
    };

    let (mon_w, mon_h, sf, mon_x, mon_y) = if let Some(mon) = monitor_under_cursor(app) {
        let sf = mon.scale_factor();
        let size = mon.size().to_logical::<f64>(sf);
        (size.width, size.height, sf, mon.position().x, mon.position().y)
    } else {
        (1440.0, 900.0, 2.0, 0, 0)
    };

    let (img_w, img_h) = if width > 0 && height > 0 {
        (width, height)
    } else {
        get_image_dimensions(path.to_string()).unwrap_or((800, 600))
    };

    // 捕获结果尺寸始终是物理像素，按目标显示器的比例换算一次。
    // 若有内容锚点，优先用锚点逻辑尺寸作为画布占位，避免与钉图/选区视觉尺寸不一致。
    let (base_w, base_h) = if let Some(anchor) = &content_anchor {
        (anchor.width, anchor.height)
    } else {
        (img_w as f64 / sf, img_h as f64 / sf)
    };
    let min_w = 820.0_f64.min(mon_w * 0.88);
    let min_h = 360.0_f64.min(mon_h * 0.88);
    let chrome_w = 24.0;
    let chrome_h = 88.0;
    let max_w = mon_w * 0.88;
    let max_h = mon_h * 0.88;
    let target_w = (base_w + chrome_w).clamp(min_w, max_w);
    let target_h = (base_h + chrome_h).clamp(min_h, max_h);

    match tauri::WebviewWindowBuilder::new(app, &label, tauri::WebviewUrl::App(url.into()))
        .title("Screenshot Editor")
        .inner_size(target_w, target_h)
        .min_inner_size(min_w, min_h)
        .decorations(false)
        .transparent(true)
        .resizable(true)
        .shadow(true)
        .visible(false)
        .focused(false)
        .always_on_top(true)
        .skip_taskbar(false)
        .build()
    {
        Ok(window) => {
            if let Some(anchor) = content_anchor {
                let place = fitted_anchor_for_window(&anchor, target_w, target_h, chrome_h);
                if let Err(error) =
                    position_editor_over_content(&window, &place, target_w, target_h, chrome_h)
                {
                    let _ = window.destroy();
                    return Err(error);
                }
            } else {
                let position = tauri::PhysicalPosition::new(
                    mon_x + ((mon_w - target_w) * sf / 2.0).round() as i32,
                    mon_y + ((mon_h - target_h) * sf / 2.0).round() as i32,
                );
                if let Err(error) = window
                    .set_position(position)
                    .and_then(|_| window.set_size(tauri::LogicalSize::new(target_w, target_h)))
                {
                    let _ = window.destroy();
                    return Err(error.to_string());
                }
            }
            log::info!("截图编辑器已创建，等待首帧: {label} ({target_w}x{target_h})");
            Ok(label)
        }
        Err(e) => Err(format!("创建截图编辑器窗口失败: {e}")),
    }
}

/// 窗口被 max 钳制缩小时，按等比缩小的画布尺寸居中对齐原锚点。
fn fitted_anchor_for_window(
    anchor: &crate::services::editor_geometry::ContentAnchor,
    target_w: f64,
    target_h: f64,
    chrome_h: f64,
) -> crate::services::editor_geometry::ContentAnchor {
    let avail_w = target_w.max(1.0);
    let avail_h = (target_h - chrome_h).max(1.0);
    if anchor.width <= avail_w + 0.5 && anchor.height <= avail_h + 0.5 {
        return *anchor;
    }
    let fit = (avail_w / anchor.width)
        .min(avail_h / anchor.height)
        .clamp(0.01, 1.0);
    let width = anchor.width * fit;
    let height = anchor.height * fit;
    crate::services::editor_geometry::ContentAnchor {
        x: anchor.x + (anchor.width - width) / 2.0,
        y: anchor.y + (anchor.height - height) / 2.0,
        width,
        height,
    }
}

/// 用 Cocoa 坐标把编辑窗叠到内容锚点上（钉图 / 框选原位）。
fn position_editor_over_content(
    window: &tauri::WebviewWindow,
    anchor: &crate::services::editor_geometry::ContentAnchor,
    target_w: f64,
    target_h: f64,
    chrome_h: f64,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use crate::services::editor_geometry::editor_frame_over_content;
        let (x, y, w, h) = editor_frame_over_content(anchor, target_w, target_h, chrome_h);
        let ns = window.ns_window().map_err(|e| e.to_string())? as usize;
        // setFrame 必须在主线程；spawn_blocking 场景下切回主线程执行。
        let (tx, rx) = std::sync::mpsc::channel();
        window
            .app_handle()
            .run_on_main_thread(move || {
                unsafe {
                    fasty_set_window_frame(ns as *mut std::ffi::c_void, x, y, w, h);
                }
                let _ = tx.send(());
            })
            .map_err(|e| e.to_string())?;
        rx.recv()
            .map_err(|_| "Failed to position screenshot editor".to_string())?;
        let _ = window.set_size(tauri::LogicalSize::new(target_w, target_h));
        return Ok(());
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, anchor, target_w, target_h, chrome_h);
        Ok(())
    }
}

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_set_window_frame(
        nswindow: *mut std::ffi::c_void,
        x: f64,
        y: f64,
        w: f64,
        h: f64,
    );
}

#[cfg(test)]
mod tests {
    use super::{
        parse_after_capture_mode, parse_editor_placement, AfterCaptureMode, EditorPlacement,
    };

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
    fn after_capture_parses_editor_and_clipboard() {
        assert_eq!(
            parse_after_capture_mode(Some("editor")),
            AfterCaptureMode::Editor
        );
        assert_eq!(
            parse_after_capture_mode(Some("clipboard")),
            AfterCaptureMode::Clipboard
        );
    }

    #[test]
    fn editor_placement_defaults_to_center() {
        assert_eq!(parse_editor_placement(None), EditorPlacement::Center);
        assert_eq!(
            parse_editor_placement(Some("unknown")),
            EditorPlacement::Center
        );
        assert_eq!(
            parse_editor_placement(Some("center")),
            EditorPlacement::Center
        );
        assert_eq!(
            parse_editor_placement(Some("inplace")),
            EditorPlacement::InPlace
        );
    }
}
