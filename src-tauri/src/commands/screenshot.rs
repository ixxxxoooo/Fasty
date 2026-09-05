// @author ygw
//! 截图工具 API — 区域截图、窗口截图、全屏截图、保存截图

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::commands::db::{db_list, db_put, db_remove};

/// 插件 ID
const PLUGIN_ID: &str = "screenshot";

/// 历史记录键前缀
const HISTORY_PREFIX: &str = "history:";

/// 缩略图最大边长（像素）
const THUMBNAIL_MAX_SIZE: u32 = 200;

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

/// 生成缩略图并返回 base64、原始宽高
fn create_thumbnail_base64(path: &Path) -> Result<(String, u32, u32), String> {
    let img = image::open(path).map_err(|e| format!("读取图片失败: {e}"))?;
    let width = img.width();
    let height = img.height();
    let thumb = img.thumbnail(THUMBNAIL_MAX_SIZE, THUMBNAIL_MAX_SIZE);

    let mut png_bytes = Vec::new();
    let mut cursor = std::io::Cursor::new(&mut png_bytes);
    thumb
        .write_to(&mut cursor, image::ImageFormat::Png)
        .map_err(|e| format!("缩略图编码失败: {e}"))?;

    let b64 = base64::engine::general_purpose::STANDARD.encode(&png_bytes);
    Ok((b64, width, height))
}

/// 截图完成后写入历史记录
fn save_history_record(path: &str) -> Result<(), String> {
    let (thumbnail, width, height) = create_thumbnail_base64(Path::new(path))?;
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
    db_put(
        PLUGIN_ID.to_string(),
        format!("{HISTORY_PREFIX}{id}"),
        value,
    )?;
    Ok(())
}

/// 执行 screencapture 并保存历史
fn run_screencapture(args: &[&str], output_path: &Path) -> Result<String, String> {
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
        save_history_record(&path_str)?;
        Ok(path_str)
    } else {
        Err("用户取消截图或截图失败".to_string())
    }
}

/// 区域截图（用户框选）— 使用 macOS screencapture -i
///
/// @returns 截图的临时文件路径
#[tauri::command]
pub fn capture_area() -> Result<String, String> {
    let path = new_screenshot_path()?;
    run_screencapture(&["-i", "-x"], &path)
}

/// 全屏截图 — 使用 macOS screencapture（无交互）
///
/// @returns 截图文件路径
#[tauri::command]
pub fn capture_fullscreen() -> Result<String, String> {
    let path = new_screenshot_path()?;
    run_screencapture(&["-x"], &path)
}

/// 窗口截图 — 使用 macOS screencapture -w（用户点击选择窗口）
///
/// @returns 截图文件路径
#[tauri::command]
pub fn capture_window() -> Result<String, String> {
    let path = new_screenshot_path()?;
    run_screencapture(&["-w", "-x"], &path)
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

    let img_data = arboard::ImageData {
        width: width as usize,
        height: height as usize,
        bytes: Cow::from(rgba.into_raw()),
    };

    let mut board = arboard::Clipboard::new().map_err(|e| format!("剪贴板初始化失败: {e}"))?;
    board
        .set_image(img_data)
        .map_err(|e| format!("写入剪贴板失败: {e}"))?;

    Ok(())
}

/// 获取截图历史记录（从 plugin_data 读取）
///
/// @param limit 最大条数，默认 50
/// @returns 按创建时间倒序排列的历史记录
#[tauri::command]
pub fn get_screenshot_history(limit: Option<usize>) -> Vec<ScreenshotRecord> {
    let max = limit.unwrap_or(50);
    let items = db_list(
        PLUGIN_ID.to_string(),
        Some(HISTORY_PREFIX.to_string()),
    );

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
    let items = db_list(
        PLUGIN_ID.to_string(),
        Some(HISTORY_PREFIX.to_string()),
    );

    if let Some(item) = items.into_iter().find(|i| i.key == key) {
        if let Ok(record) = serde_json::from_str::<ScreenshotRecord>(&item.value) {
            if Path::new(&record.path).exists() {
                let _ = fs::remove_file(&record.path);
            }
        }
    }

    db_remove(PLUGIN_ID.to_string(), key)
}
