// @author ixxxxoooo
//! 剪贴板相关 Tauri 命令 — 提供给插件的系统级 API

use crate::models::ClipboardEntry;
use crate::services::clipboard_service;
use crate::services::permission_guard::require_permission;

/// 获取剪贴板历史（支持按类型筛选）
///
/// @param limit 最大条数，默认 100
/// @param content_type 可选类型筛选：text / image / file
#[tauri::command]
pub async fn get_clipboard_history(
    plugin_id: Option<String>,
    limit: Option<i64>,
    content_type: Option<String>,
) -> Result<Vec<ClipboardEntry>, String> {
    require_permission(plugin_id.as_deref(), "clipboard.read")?;
    tokio::task::spawn_blocking(move || {
        Ok(clipboard_service::get_history(
            limit.unwrap_or(100),
            content_type.as_deref(),
        ))
    })
    .await
    .map_err(|e| format!("线程异常: {e}"))?
}

/// 获取收藏条目
///
/// @param limit 最大条数，默认 100
#[tauri::command]
pub async fn get_clipboard_favorites(
    plugin_id: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<ClipboardEntry>, String> {
    require_permission(plugin_id.as_deref(), "clipboard.read")?;
    tokio::task::spawn_blocking(move || Ok(clipboard_service::get_favorites(limit.unwrap_or(100))))
        .await
        .map_err(|e| format!("线程异常: {e}"))?
}

/// 搜索剪贴板历史
///
/// @param query 搜索关键词
/// @param limit 最大条数，默认 50
#[tauri::command]
pub async fn search_clipboard(
    plugin_id: Option<String>,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<ClipboardEntry>, String> {
    require_permission(plugin_id.as_deref(), "clipboard.read")?;
    tokio::task::spawn_blocking(move || {
        Ok(clipboard_service::search_history(&query, limit.unwrap_or(50)))
    })
    .await
    .map_err(|e| format!("线程异常: {e}"))?
}

/// 添加剪贴板条目
///
/// @param content 内容
/// @param content_type 类型，默认 text
#[tauri::command]
pub async fn add_clipboard_entry(
    plugin_id: Option<String>,
    content: String,
    content_type: Option<String>,
) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "clipboard.write")?;
    let content_type = content_type.unwrap_or_else(|| "text".to_string());
    tokio::task::spawn_blocking(move || {
        clipboard_service::add_entry(&content, &content_type, None);
        Ok(())
    })
    .await
    .map_err(|e| format!("线程异常: {e}"))?
}

/// 删除剪贴板条目
///
/// @param id 条目 ID
#[tauri::command]
pub async fn delete_clipboard_entry(plugin_id: Option<String>, id: i64) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "clipboard.write")?;
    tokio::task::spawn_blocking(move || {
        clipboard_service::delete_entry(id);
        Ok(())
    })
    .await
    .map_err(|e| format!("线程异常: {e}"))?
}

/// 清空剪贴板历史（保留置顶和收藏）
#[tauri::command]
pub async fn clear_clipboard_history(plugin_id: Option<String>) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "clipboard.write")?;
    tokio::task::spawn_blocking(move || {
        clipboard_service::clear_history();
        Ok(())
    })
    .await
    .map_err(|e| format!("线程异常: {e}"))?
}

/// 切换剪贴板条目置顶状态
///
/// @param id 条目 ID
#[tauri::command]
pub async fn toggle_clipboard_pin(plugin_id: Option<String>, id: i64) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "clipboard.write")?;
    tokio::task::spawn_blocking(move || {
        clipboard_service::toggle_pin(id);
        Ok(())
    })
    .await
    .map_err(|e| format!("线程异常: {e}"))?
}

/// 切换剪贴板条目收藏状态
///
/// @param id 条目 ID
#[tauri::command]
pub async fn toggle_clipboard_favorite(plugin_id: Option<String>, id: i64) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "clipboard.write")?;
    tokio::task::spawn_blocking(move || {
        clipboard_service::toggle_favorite(id);
        Ok(())
    })
    .await
    .map_err(|e| format!("线程异常: {e}"))?
}

/// 写入系统剪贴板（供插件调用的系统级 API）
///
/// @param plugin_id 调用方插件 ID
/// @param content 要写入的文本
#[tauri::command]
pub async fn write_to_clipboard(plugin_id: Option<String>, content: String) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "clipboard.write")?;
    tokio::task::spawn_blocking(move || {
        let mut board = arboard::Clipboard::new().map_err(|e| format!("剪贴板初始化失败: {e}"))?;
        board
            .set_text(&content)
            .map_err(|e| format!("写入剪贴板失败: {e}"))?;
        Ok(())
    })
    .await
    .map_err(|e| format!("线程异常: {e}"))?
}

/// 将本地图片文件写回系统剪贴板（用于历史中的 image 路径条目）
#[tauri::command]
pub async fn write_image_file_to_clipboard(
    plugin_id: Option<String>,
    path: String,
) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "clipboard.write")?;
    tokio::task::spawn_blocking(move || clipboard_service::write_image_file_to_clipboard(&path))
        .await
        .map_err(|e| format!("线程异常: {e}"))?
}

/// 启停剪贴板后台监听（与设置 clipboard_enabled 同步）
///
/// # 参数
/// - `enabled`: true 启动，false 停止
#[tauri::command]
pub fn set_clipboard_monitor(enabled: bool) {
    clipboard_service::set_monitor_enabled(enabled);
}

/// 查询剪贴板监听是否运行中
#[tauri::command]
pub fn is_clipboard_monitoring() -> bool {
    clipboard_service::is_monitoring()
}

/// 读取剪贴板中的图片（返回 base64 编码的 PNG）
///
/// @requires clipboard.read
#[tauri::command]
pub async fn clipboard_read_image(plugin_id: Option<String>) -> Result<Option<String>, String> {
    require_permission(plugin_id.as_deref(), "clipboard.read")?;
    tokio::task::spawn_blocking(move || {
        let mut board = arboard::Clipboard::new().map_err(|e| format!("剪贴板初始化失败: {e}"))?;
        match board.get_image() {
            Ok(img_data) => {
                // 将 arboard ImageData 转为 PNG base64
                let rgba = image::RgbaImage::from_raw(
                    img_data.width as u32,
                    img_data.height as u32,
                    img_data.bytes.into_owned(),
                )
                .ok_or_else(|| "图片数据转换失败".to_string())?;

                let mut png_buf = std::io::Cursor::new(Vec::new());
                rgba.write_to(&mut png_buf, image::ImageFormat::Png)
                    .map_err(|e| format!("PNG 编码失败: {e}"))?;

                use base64::Engine;
                let b64 = base64::engine::general_purpose::STANDARD.encode(png_buf.into_inner());
                Ok(Some(b64))
            }
            Err(_) => Ok(None), // 剪贴板中没有图片
        }
    })
    .await
    .map_err(|e| format!("线程异常: {e}"))?
}
