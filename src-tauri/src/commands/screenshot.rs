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
use std::process::Command;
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

/// 冻结截取的全屏画面（物理像素坐标系，用于全屏选择层展示与裁切）
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct FrozenScreen {
    /// 全屏图片文件路径
    pub image_path: String,
    /// 显示器原点（物理像素，主屏为 0）
    pub x: i32,
    pub y: i32,
    /// 全屏图片物理宽度
    pub width: u32,
    /// 全屏图片物理高度
    pub height: u32,
    /// 显示器缩放系数
    pub scale_factor: f64,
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

/// 冻结截取主屏全屏画面，供全屏选择层展示与后续原位裁切。
///
/// 使用系统 `screencapture -x`（非交互、静音），返回图片路径与显示器物理信息，
/// 由前端在全屏选择层中拖选后调用 `crop_screenshot` 得到精确选区坐标。
#[tauri::command]
pub async fn capture_full_display_frozen(
    app: tauri::AppHandle,
    plugin_id: Option<String>,
) -> Result<FrozenScreen, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    tauri::async_runtime::spawn_blocking(move || capture_full_display_frozen_inner(&app))
        .await
        .map_err(|e| e.to_string())?
}

/// 内部：冻结截取主屏全屏画面（同步）
fn capture_full_display_frozen_inner(app: &tauri::AppHandle) -> Result<FrozenScreen, String> {
    let path = new_screenshot_path()?;
    let out = Command::new("/usr/sbin/screencapture")
        .args(["-x"])
        .arg(&path)
        .output()
        .map_err(|e| format!("无法启动系统截图: {e}"))?;
    if !out.status.success() || !path.is_file() {
        let _ = fs::remove_file(&path);
        return Err("截取全屏失败或缺少屏幕录制权限 / Screen capture failed".into());
    }
    let (width, height) =
        image::image_dimensions(&path).map_err(|e| format!("读取全屏尺寸失败: {e}"))?;
    let mon = app
        .primary_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("未找到主显示器 / No primary monitor")?;
    Ok(FrozenScreen {
        image_path: path.to_string_lossy().into_owned(),
        x: mon.position().x,
        y: mon.position().y,
        width,
        height,
        scale_factor: mon.scale_factor(),
    })
}

/// 创建全屏选择层窗口（前端选择层负责拖选、裁切并原位打开冻结编辑层）
fn open_select_window(app: &tauri::AppHandle, full: &FrozenScreen) -> Result<String, String> {
    app.asset_protocol_scope()
        .allow_file(&full.image_path)
        .map_err(|e| e.to_string())?;
    let sf = if full.scale_factor > 0.0 { full.scale_factor } else { 2.0 };
    let label = format!(
        "screenshot-select-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
    );
    let encoded = urlencoding::encode(&full.image_path);
    let url = format!(
        "/#/screenshot-select?file={encoded}&x={}&y={}&w={}&h={}&sf={sf}",
        full.x, full.y, full.width, full.height
    );
    let logical_w = ((full.width as f64 / sf).round() as u32).max(1);
    let logical_h = ((full.height as f64 / sf).round() as u32).max(1);

    match tauri::WebviewWindowBuilder::new(app, &label, tauri::WebviewUrl::App(url.into()))
        .title("Screenshot Select")
        .inner_size(logical_w as f64, logical_h as f64)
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
            let position = tauri::PhysicalPosition::new(full.x, full.y);
            if let Err(error) = window.set_position(position) {
                let _ = window.destroy();
                return Err(error.to_string());
            }
            log::info!("全屏选择层已创建，等待首帧: {label} ({logical_w}x{logical_h})");
            Ok(label)
        }
        Err(e) => Err(format!("创建全屏选择层失败: {e}")),
    }
}

/// 快捷键链路：区域截图（冻结模式）— 隐藏主窗口 → 冻结主屏 → 打开全屏选择层。
///
/// 后续裁切与原位冻结编辑层由选择层前端自动接管，无需在此等待。
#[tauri::command]
pub async fn capture_area_frozen(
    app: tauri::AppHandle,
    plugin_id: Option<String>,
) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    if let Some(win) = app.get_webview_window("launcher") {
        let _ = win.hide();
    }
    tauri::async_runtime::spawn_blocking(move || {
        // 给窗口隐藏一个合成帧的时间，避免把主窗口截进冻结图
        std::thread::sleep(std::time::Duration::from_millis(150));
        let full = capture_full_display_frozen_inner(&app)?;
        open_select_window(&app, &full)?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 从全屏冻结图中按物理像素坐标裁切出选区，并写入历史与系统剪贴板。
///
/// # 参数
/// - `path`: 全屏冻结图路径
/// - `x` / `y`: 选区左上角（绝对物理像素）
/// - `width` / `height`: 选区物理宽高
#[tauri::command]
pub async fn crop_screenshot(
    app: tauri::AppHandle,
    path: String,
    x: u32,
    y: u32,
    width: u32,
    height: u32,
    plugin_id: Option<String>,
) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    if width == 0 || height == 0 || x > i32::MAX as u32 || y > i32::MAX as u32 {
        return Err("非法裁切区域 / Invalid crop bounds".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let out_path = new_screenshot_path()?;
        let source = image::open(&path).map_err(|e| format!("读取全屏图失败: {e}"))?;
        let src_w = source.width();
        let src_h = source.height();
        // 防御性夹紧，避免越界
        let cx = x.min(src_w);
        let cy = y.min(src_h);
        let cw = width.min(src_w.saturating_sub(cx));
        let ch = height.min(src_h.saturating_sub(cy));
        if cw == 0 || ch == 0 {
            return Err("选区为空 / Empty selection".into());
        }
        let cropped = source.crop_imm(cx, cy, cw, ch);
        cropped
            .save_with_format(&out_path, image::ImageFormat::Png)
            .map_err(|e| format!("保存裁切图失败: {e}"))?;

        let out_str = out_path.to_string_lossy().into_owned();
        let bg = out_str.clone();
        queue_history(app, bg);
        Ok(CaptureResult { path: out_str, width: cw, height: ch })
    })
    .await
    .map_err(|e| e.to_string())?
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
