// @author ixxxxoooo
//! 截图工具 API — 区域截图、窗口截图、全屏截图、保存截图

use crate::services::permission_guard::require_permission;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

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
    let filename = format!(
        "screenshot_{}.png",
        chrono::Local::now().format("%Y%m%d_%H%M%S")
    );
    Ok(dir.join(filename))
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
fn save_history_record(path: &str) -> Result<(u32, u32), String> {
    let img = image::open(path).map_err(|e| format!("读取图片失败: {e}"))?;
    let width = img.width();
    let height = img.height();

    // 自动将截图复制到系统剪贴板，方便立即 ⌘V 粘贴
    let rgba = img.to_rgba8();
    if let Err(e) = copy_rgba_to_clipboard(width, height, rgba.into_raw()) {
        log::warn!("自动复制截图到系统剪贴板失败: {e}");
    } else {
        log::info!("截图已成功自动复制到系统剪贴板: {path}");
    }

    let thumb = img.thumbnail(THUMBNAIL_MAX_SIZE, THUMBNAIL_MAX_SIZE);
    let mut png_bytes = Vec::new();
    let mut cursor = std::io::Cursor::new(&mut png_bytes);
    thumb
        .write_to(&mut cursor, image::ImageFormat::Png)
        .map_err(|e| format!("缩略图编码失败: {e}"))?;

    let thumbnail = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
    let id = chrono::Local::now().timestamp_millis().to_string();
    let created_at = chrono::Local::now().format("%Y-%m-%d %H:%M:%S").to_string();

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

/// 执行 screencapture 并保存历史
fn run_screencapture(args: &[&str], output_path: &Path) -> Result<CaptureResult, String> {
    let mut cmd = Command::new("screencapture");
    for arg in args {
        cmd.arg(*arg);
    }
    cmd.arg(output_path);

    let status = cmd
        .status()
        .map_err(|e| format!("执行 screencapture 失败: {e}"))?;

    if status.success() && output_path.exists() {
        let path_str = output_path.to_string_lossy().to_string();
        let (width, height) = save_history_record(&path_str)?;
        Ok(CaptureResult {
            path: path_str,
            width,
            height,
        })
    } else {
        Err("用户取消截图或截图失败".to_string())
    }
}

/// 区域截图（用户框选）— 使用 macOS screencapture -i
///
/// @param plugin_id 调用方插件 ID
/// @returns 截图结果（文件路径及尺寸）
#[tauri::command]
pub fn capture_area(plugin_id: Option<String>) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    let path = new_screenshot_path()?;
    run_screencapture(&["-i", "-x"], &path)
}

/// 全屏截图 — 使用 macOS screencapture（无交互）
///
/// @param plugin_id 调用方插件 ID
/// @returns 截图结果（文件路径及尺寸）
#[tauri::command]
pub fn capture_fullscreen(plugin_id: Option<String>) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    let path = new_screenshot_path()?;
    run_screencapture(&["-x"], &path)
}

/// 窗口截图 — 使用 macOS screencapture -w（用户点击选择窗口）
///
/// @param plugin_id 调用方插件 ID
/// @returns 截图结果（文件路径及尺寸）
#[tauri::command]
pub fn capture_window(plugin_id: Option<String>) -> Result<CaptureResult, String> {
    require_permission(plugin_id.as_deref(), "screen.capture")?;
    let path = new_screenshot_path()?;
    run_screencapture(&["-w", "-x"], &path)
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
pub fn open_screenshot_editor(
    app: tauri::AppHandle,
    path: String,
    width: Option<u32>,
    height: Option<u32>,
) -> Result<(), String> {
    open_editor_window(&app, &path, width.unwrap_or(0), height.unwrap_or(0))
}

/// 内部：创建截图编辑器 WebviewWindow
pub fn open_editor_window(
    app: &tauri::AppHandle,
    path: &str,
    width: u32,
    height: u32,
) -> Result<(), String> {
    let label = format!(
        "screenshot-editor-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
    );
    let encoded = urlencoding::encode(path);
    let url = format!("/#/screenshot-editor?file={encoded}");

    let (mon_w, mon_h, sf) = if let Ok(Some(mon)) = app.primary_monitor() {
        let sf = mon.scale_factor();
        let size = mon.size().to_logical::<f64>(sf);
        (size.width, size.height, sf)
    } else {
        (1440.0, 900.0, 2.0)
    };

    let (img_w, img_h) = if width > 0 && height > 0 {
        (width, height)
    } else {
        get_image_dimensions(path.to_string()).unwrap_or((800, 600))
    };

    let mut base_w = (img_w as f64) / sf;
    let mut base_h = (img_h as f64) / sf;
    // 防御：若传入尺寸已是逻辑像素（接近显示器尺寸），不再除以 scale_factor
    if base_w > mon_w * 1.2 || base_h > mon_h * 1.2 {
        base_w = img_w as f64;
        base_h = img_h as f64;
        if base_w > mon_w * 1.2 || base_h > mon_h * 1.2 {
            // 仍然过大，按显示器比例缩放
            let scale = (mon_w * 0.85 / base_w).min(mon_h * 0.85 / base_h).min(1.0);
            base_w *= scale;
            base_h *= scale;
        }
    }
    let min_w = 820.0;
    let min_h = 360.0;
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
        .center()
        .decorations(false)
        .transparent(true)
        .resizable(true)
        .shadow(true)
        .visible(true)
        .always_on_top(true)
        .skip_taskbar(false)
        .build()
    {
        Ok(win) => {
            log::info!("弹出截图编辑器窗口: {label} ({target_w}x{target_h})");
            // 确保窗口可见并置顶，避免被 launcher 遮挡或创建后未显示
            let _ = win.show();
            let _ = win.set_focus();
            let _ = win.set_always_on_top(true);
            Ok(())
        }
        Err(e) => Err(format!("创建截图编辑器窗口失败: {e}")),
    }
}
