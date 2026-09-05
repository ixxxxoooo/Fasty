// @author ygw
//! 剪贴板相关 Tauri 命令

use crate::models::ClipboardEntry;
use crate::services::clipboard_service;

/// 获取剪贴板历史
#[tauri::command]
pub fn get_clipboard_history(limit: Option<i64>) -> Vec<ClipboardEntry> {
    clipboard_service::get_history(limit.unwrap_or(50))
}

/// 添加剪贴板条目
#[tauri::command]
pub fn add_clipboard_entry(content: String, content_type: Option<String>) {
    let content_type = content_type.unwrap_or_else(|| "text".to_string());
    clipboard_service::add_entry(&content, &content_type, None);
}

/// 删除剪贴板条目
#[tauri::command]
pub fn delete_clipboard_entry(id: i64) {
    clipboard_service::delete_entry(id);
}

/// 清空剪贴板历史
#[tauri::command]
pub fn clear_clipboard_history() {
    clipboard_service::clear_history();
}

/// 切换剪贴板条目置顶状态
#[tauri::command]
pub fn toggle_clipboard_pin(id: i64) {
    clipboard_service::toggle_pin(id);
}
