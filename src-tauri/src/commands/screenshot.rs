// @author ixxxxoooo
//! 截图工具 API — 区域截图、窗口截图、全屏截图、保存截图

use crate::point_in_monitor;
use crate::services::permission_guard::require_permission;
use tauri::{Manager, Emitter};
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use crate::services::screenshot_capture::{self, CaptureMode};

use crate::commands::db::{db_list_sync, db_put_sync, db_remove_sync};

/// 插件 ID
const PLUGIN_ID: &str = "screenshot";

/// 历史记录键前缀
const HISTORY_PREFIX: &str = "history:";

/// 缩略图最大边长（像素）
const THUMBNAIL_MAX_SIZE: u32 = 200;

/// 截图结果（含文件路径与原始尺寸）
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct CaptureResult {
    pub path: String,
    pub width: u32,
    pub height: u32,
}

/// 覆盖层捕获会话信息（供前端定位与换算像素坐标）
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct CaptureOverlayInfo {
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
    pub display_id: u32,
    pub origin_x: i32,
    pub origin_y: i32,
}

/// 窗口帧（物理像素、左上角原点，相对目标显示器）
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct WindowFrame {
    pub app: String,
    pub title: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// 存活的覆盖层窗口标签，用于确认/取消时统一关闭
static OVERLAY_WINDOWS: OnceLock<Mutex<Vec<String>>> = OnceLock::new();
fn overlay_windows() -> &'static Mutex<Vec<String>> {
    OVERLAY_WINDOWS.get_or_init(|| Mutex::new(Vec::new()))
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

/// 截图完成后写入历史记录、自动复制到剪贴板并返回原始尺寸
fn save_history_record(path: &str, clipboard_version: isize) -> Result<(u32, u32), String> {
    let img = image::open(path).map_err(|e| format!("读取图片失败: {e}"))?;
    let width = img.width();
    let height = img.height();

    // 自动将截图复制到系统剪贴板，方便立即 ⌘V 粘贴
    if crate::services::window_detector::get_pasteboard_change_count() == clipboard_version {
    let rgba = img.to_rgba8();
    if let Err(e) = copy_rgba_to_clipboard(width, height, rgba.into_raw()) {
        log::warn!("自动复制截图到系统剪贴板失败: {e}");
    } else {
        log::info!("截图已成功自动复制到系统剪贴板: {path}");
    }

    }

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
    type HistoryJob = (tauri::AppHandle, String, isize);
    static QUEUE: std::sync::OnceLock<std::sync::mpsc::SyncSender<HistoryJob>> = std::sync::OnceLock::new();
    let queue = QUEUE.get_or_init(|| {
        let (sender, receiver) = std::sync::mpsc::sync_channel::<HistoryJob>(8);
        std::thread::spawn(move || {
            for (app, path, version) in receiver {
                match save_history_record(&path, version) {
                    Ok(_) => { let _ = app.emit("screenshot-history-updated", ()); },
                    Err(error) => log::warn!("Screenshot history failed: {error}"),
                }
            }
        });
        sender
    });
    if queue.try_send((app, path, crate::services::window_detector::get_pasteboard_change_count())).is_err() { log::warn!("Screenshot history queue is full; captured file remains available"); }
}

/// 系统捕获完成即返回，历史和缩略图在独立队列中处理，不阻塞展示。
async fn capture_and_record(app: tauri::AppHandle, mode: CaptureMode) -> Result<CaptureResult, String> {
    let path = screenshot_capture::capture(mode, new_screenshot_path()?).await?;
    let (width, height) = image::image_dimensions(&path).map_err(|e| e.to_string())?;
    let path_str = path.to_string_lossy().into_owned();
    let background_path = path_str.clone();
    queue_history(app, background_path);

    Ok(CaptureResult { path: path_str, width, height })
}

#[tauri::command]
pub async fn capture_area(app: tauri::AppHandle, plugin_id: Option<String>) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    capture_and_record(app, CaptureMode::Area).await
}

#[tauri::command]
pub async fn capture_fullscreen(app: tauri::AppHandle, plugin_id: Option<String>) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    capture_and_record(app, CaptureMode::Fullscreen).await
}

#[tauri::command]
pub async fn capture_window(app: tauri::AppHandle, plugin_id: Option<String>) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    capture_and_record(app, CaptureMode::Window).await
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

/// 启动交互式截图覆盖层：SCK 捕获整屏 → 创建覆盖层窗口。
///
/// # 参数
/// - `mode`: `area`（自定义框选）或 `window`（覆盖层内点击选窗）
///
/// # 返回值
/// 覆盖层会话信息（临时图路径、原始像素尺寸、缩放因子、显示器 ID）
#[tauri::command]
pub async fn start_interactive_capture(
    app: tauri::AppHandle,
    mode: String,
    plugin_id: Option<String>,
) -> Result<CaptureOverlayInfo, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    if !matches!(mode.as_str(), "area" | "window") {
        return Err("Unsupported capture mode".into());
    }
    let mon = monitor_under_cursor(&app).ok_or("找不到光标所在显示器")?;
    let scale_factor = mon.scale_factor();
    let mon_size = mon.size().to_logical::<f64>(scale_factor);
    let mon_pos = mon.position();
    let display_id = screenshot_capture::display_id_under_cursor();

    // 捕获光标所在显示器整屏（临时文件，不写入历史）
    let path = screenshot_capture::unique_image_path(&std::env::temp_dir());
    let captured = screenshot_capture::capture_display(display_id, path.clone()).await?;
    let (width, height) = image::image_dimensions(&captured).map_err(|e| e.to_string())?;
    let path_str = captured.to_string_lossy().into_owned();
    app.asset_protocol_scope().allow_file(&captured).map_err(|e| e.to_string())?;

    let label = format!(
        "capture-overlay-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
    );
    let encoded = urlencoding::encode(&path_str);
    let url = format!("/#/capture-overlay?file={encoded}&mode={mode}&sf={scale_factor}&displayId={display_id}");

    let window = tauri::WebviewWindowBuilder::new(
        &app,
        &label,
        tauri::WebviewUrl::App(url.into()),
    )
    .title("Capture Overlay")
    .decorations(false)
    .transparent(false)
    .shadow(false)
    .always_on_top(true)
    .resizable(false)
    .skip_taskbar(true)
    .visible(false)
    .focused(false)
    .build()
    .map_err(|e| format!("创建截图覆盖层失败: {e}"))?;

    // 手动 set_size/set_position 铺满目标显示器，避免 maximized 落到主屏或进入独立 Space
    if let Err(error) = window
        .set_size(tauri::LogicalSize::new(mon_size.width, mon_size.height))
        .and_then(|_| window.set_position(tauri::PhysicalPosition::new(mon_pos.x, mon_pos.y)))
    {
        let _ = window.destroy();
        return Err(error.to_string());
    }

    overlay_windows()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .push(label.clone());
    log::info!("截图覆盖层已创建: {label} ({mode})");
    let _ = app.emit("capture-overlay-started", ());

    Ok(CaptureOverlayInfo {
        path: path_str,
        width,
        height,
        scale_factor,
        display_id,
        origin_x: mon_pos.x,
        origin_y: mon_pos.y,
    })
}

/// 全局快捷键 / 搜索结果入口：区域截图（覆盖层链路）。
///
/// 与插件 UI 不同，此路径没有前端负责隐藏主窗口，因此先在 Rust 侧隐藏 launcher
/// 并等待一个合成帧，再复用 `start_interactive_capture` 打开覆盖层。
#[tauri::command]
pub async fn capture_area_overlay(
    app: tauri::AppHandle,
    plugin_id: Option<String>,
) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    if let Some(win) = app.get_webview_window("launcher") {
        let _ = win.hide();
    }
    // 给窗口隐藏一个合成帧的时间，避免把主窗口截进覆盖层底图
    tauri::async_runtime::spawn_blocking(|| std::thread::sleep(std::time::Duration::from_millis(150)))
        .await
        .map_err(|e| e.to_string())?;
    start_interactive_capture(app, "area".to_string(), plugin_id).await?;
    Ok(())
}

/// 裁剪选区并原位打开冻结编辑层（Snipaste 式选区原地编辑），然后关闭覆盖层。
///
/// # 参数
/// - `path`: 覆盖层临时整屏图
/// - `x/y/width/height`: 选区的图像像素矩形（自动 clamp 到图像边界）
///
/// 覆盖层窗口铺满目标显示器、左上角对齐显示器物理原点，因此裁剪后的选区
/// 在全局屏幕中的绝对物理坐标 = 覆盖层窗口位置 + 裁剪原点。
#[tauri::command]
pub async fn confirm_overlay_capture(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    path: String,
    x: i64,
    y: i64,
    width: u64,
    height: u64,
    plugin_id: Option<String>,
) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    if width == 0 || height == 0 {
        return Err("选区为空".into());
    }
    let (result, cx, cy) = crop_captured(&app, &path, x, y, width, height).await?;
    let origin = window.outer_position().map_err(|e| e.to_string())?;
    let abs_x = origin.x.saturating_add(cx as i32);
    let abs_y = origin.y.saturating_add(cy as i32);
    open_frozen_overlay_inner(&app, &result.path, abs_x, abs_y, result.width, result.height)?;
    log::info!("截图原位冻结编辑层已打开，关闭覆盖层");
    close_overlay_windows(&app);
    let _ = app.emit("capture-overlay-finished", serde_json::json!({ "ok": true }));
    Ok(result)
}

/// 取消截图，关闭覆盖层并通知插件。
#[tauri::command]
pub fn cancel_overlay_capture(app: tauri::AppHandle) -> Result<(), String> {
    close_overlay_windows(&app);
    let _ = app.emit("capture-overlay-finished", serde_json::json!({ "ok": false }));
    Ok(())
}

/// 获取目标显示器上可见窗口帧列表（供吸附与点击选窗）。
#[tauri::command]
pub async fn get_window_frames(
    display_id: u32,
    plugin_id: Option<String>,
) -> Result<Vec<WindowFrame>, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    let tmp = screenshot_capture::unique_image_path(&std::env::temp_dir());
    let tmp_str = tmp.clone();
    tauri::async_runtime::spawn_blocking(move || {
        screenshot_capture::window_frames(display_id, &tmp_str)
    })
    .await
    .map_err(|e| e.to_string())??;
    let data = fs::read_to_string(&tmp).unwrap_or_default();
    let _ = fs::remove_file(&tmp);
    Ok(serde_json::from_str(&data).unwrap_or_default())
}

/// 将请求的裁剪矩形 clamp 到图像边界内；返回 `(x, y, w, h)`。
fn clamp_crop_rect(sw: u32, sh: u32, x: i64, y: i64, w: u64, h: u64) -> Option<(u32, u32, u32, u32)> {
    let cx = x.clamp(0, sw as i64 - 1) as u32;
    let cy = y.clamp(0, sh as i64 - 1) as u32;
    let cw = (w as u32).min(sw - cx);
    let ch = (h as u32).min(sh - cy);
    if cw == 0 || ch == 0 {
        None
    } else {
        Some((cx, cy, cw, ch))
    }
}

/// 从整屏临时图裁剪选区到 `~/.fasty/screenshots/`，并异步写历史 + 自动复制。
///
/// 返回裁剪结果与裁剪原点 `(result, cx, cy)`，供原位冻结编辑层定位。
async fn crop_captured(
    app: &tauri::AppHandle,
    source: &str,
    x: i64,
    y: i64,
    width: u64,
    height: u64,
) -> Result<(CaptureResult, u32, u32), String> {
    let src = PathBuf::from(source);
    let (sw, sh) = image::image_dimensions(&src).map_err(|e| e.to_string())?;
    let (cx, cy, cw, ch) =
        clamp_crop_rect(sw, sh, x, y, width, height).ok_or("裁剪区域无效")?;
    let dest = new_screenshot_path()?;
    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut img = image::open(&src).map_err(|e| e.to_string())?;
        let cropped = image::imageops::crop(&mut img, cx, cy, cw, ch).to_image();
        cropped.save(&dest).map_err(|e| e.to_string())?;
        Ok::<PathBuf, String>(dest)
    })
    .await
    .map_err(|e| e.to_string())??;

    let result_str = result.to_string_lossy().into_owned();
    let (width, height) = image::image_dimensions(&result_str).map_err(|e| e.to_string())?;
    queue_history(app.clone(), result_str.clone());
    Ok((
        CaptureResult {
            path: result_str,
            width,
            height,
        },
        cx,
        cy,
    ))
}

/// 关闭所有存活覆盖层窗口。
fn close_overlay_windows(app: &tauri::AppHandle) {
    let labels = overlay_windows()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .drain(..)
        .collect::<Vec<_>>();
    for label in labels {
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.destroy();
        }
    }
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
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || open_editor_window(&app, &path, width.unwrap_or(0), height.unwrap_or(0)))
        .await.map_err(|e| e.to_string())?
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
pub fn open_editor_window(
    app: &tauri::AppHandle,
    path: &str,
    width: u32,
    height: u32,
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
    let url = format!("/#/screenshot-editor?file={encoded}");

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
    let base_w = img_w as f64 / sf;
    let base_h = img_h as f64 / sf;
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
            let position = tauri::PhysicalPosition::new(mon_x + ((mon_w - target_w) * sf / 2.0).round() as i32, mon_y + ((mon_h - target_h) * sf / 2.0).round() as i32);
            if let Err(error) = window.set_position(position).and_then(|_| window.set_size(tauri::LogicalSize::new(target_w, target_h))) {
                let _ = window.destroy(); return Err(error.to_string());
            }
            log::info!("截图编辑器已创建，等待首帧: {label} ({target_w}x{target_h})");
            Ok(label)
        }
        Err(e) => Err(format!("创建截图编辑器窗口失败: {e}")),
    }
}

/// 悬浮编辑栏高度（逻辑像素）
const OVERLAY_TOOLBAR_H: f64 = 64.0;

/// 定位包含指定物理坐标点的显示器（与 `monitor_under_cursor` 相同的物理坐标判定逻辑）
fn monitor_at(app: &tauri::AppHandle, px: i32, py: i32) -> Option<(i32, i32, f64)> {
    let monitors = app.available_monitors().ok()?;
    if monitors.is_empty() {
        let mon = app.primary_monitor().ok().flatten()?;
        return Some((mon.position().x, mon.position().y, mon.scale_factor()));
    }
    for mon in monitors {
        let pos = mon.position();
        let size = mon.size();
        if point_in_monitor(px, py, pos.x, pos.y, size.width, size.height) {
            return Some((pos.x, pos.y, mon.scale_factor()));
        }
    }
    let mon = app.primary_monitor().ok().flatten()?;
    Some((mon.position().x, mon.position().y, mon.scale_factor()))
}

/// 打开原位冻结编辑层窗口，固定在选区物理坐标处（含下方悬浮编辑栏高度）。
///
/// 与 `open_editor_window` 类似，但窗口被放置在选区原位而非屏幕中央。
#[tauri::command]
pub async fn open_frozen_overlay(
    app: tauri::AppHandle,
    path: String,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || open_frozen_overlay_inner(&app, &path, x, y, width, height))
        .await
        .map_err(|e| e.to_string())?
}

/// 内部：创建原位冻结编辑层 WebviewWindow
pub fn open_frozen_overlay_inner(
    app: &tauri::AppHandle,
    path: &str,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) -> Result<String, String> {
    app.asset_protocol_scope().allow_file(path).map_err(|e| e.to_string())?;
    if width == 0 || height == 0 {
        return Err("非法冻结区域 / Invalid overlay bounds".into());
    }
    let (mon_x, mon_y, sf) = monitor_at(app, x + (width / 2) as i32, y + (height / 2) as i32)
        .ok_or("未找到显示器 / No monitor found")?;

    let label = format!(
        "screenshot-overlay-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
    );
    // 窗口宽度至少容纳悬浮编辑栏，窄选区时向右扩展透明区域承载编辑栏
    let overlay_w = (width as f64 / sf).max(320.0);
    let overlay_h = height as f64 / sf;
    let total_h = overlay_h + OVERLAY_TOOLBAR_H;
    let encoded = urlencoding::encode(path);
    let url = format!("/#/screenshot-overlay?file={encoded}&w={overlay_w}&h={overlay_h}");

    let logical_x = (x - mon_x) as f64 / sf;
    let logical_y = (y - mon_y) as f64 / sf;

    match tauri::WebviewWindowBuilder::new(app, &label, tauri::WebviewUrl::App(url.into()))
        .title("Screenshot Overlay")
        .inner_size(overlay_w.round(), total_h.round())
        .min_inner_size(120.0, 120.0)
        .decorations(false)
        .transparent(true)
        .resizable(false)
        .shadow(false)
        .visible(false)
        .focused(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .build()
    {
        Ok(window) => {
            let position = tauri::PhysicalPosition::new(
                mon_x + (logical_x * sf).round() as i32,
                mon_y + (logical_y * sf).round() as i32,
            );
            if let Err(error) = window.set_position(position) {
                let _ = window.destroy();
                return Err(error.to_string());
            }
            log::info!("原位冻结编辑层已创建，等待首帧: {label} ({overlay_w}x{total_h})");
            Ok(label)
        }
        Err(e) => Err(format!("创建冻结编辑层窗口失败: {e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamps_crop_rect_to_image_bounds() {
        // 完全在图像内
        assert_eq!(clamp_crop_rect(1920, 1080, 10, 20, 100, 50), Some((10, 20, 100, 50)));
        // 超出右下边界 → 截断
        assert_eq!(clamp_crop_rect(1920, 1080, 1900, 1060, 100, 100), Some((1900, 1060, 20, 20)));
        // 负坐标 → clamp 到 0
        assert_eq!(clamp_crop_rect(1920, 1080, -50, -20, 100, 50), Some((0, 0, 100, 50)));
        // 空选区 → None
        assert_eq!(clamp_crop_rect(1920, 1080, 0, 0, 0, 50), None);
        // 完全在图像外 → clamp 到最右下角，退化为 1×1 有效选区
        assert_eq!(clamp_crop_rect(1920, 1080, 2000, 2000, 10, 10), Some((1919, 1079, 1, 1)));
    }

    #[test]
    fn window_frame_deserializes_from_json() {
        let json = r#"[{"app":"Safari","title":"Fasty","x":10.5,"y":20.0,"w":800.0,"h":600.0}]"#;
        let frames: Vec<WindowFrame> = serde_json::from_str(json).unwrap();
        assert_eq!(frames.len(), 1);
        assert_eq!(frames[0].app, "Safari");
        assert_eq!(frames[0].w, 800.0);
    }
}
