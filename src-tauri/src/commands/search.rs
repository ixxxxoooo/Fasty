// @author ygw
//! 搜索相关 Tauri 命令

use crate::models::SearchItem;
use crate::services::search_engine;

/// 执行全局搜索
#[tauri::command]
pub fn search(query: String) -> Vec<SearchItem> {
    search_engine::search(&query)
}
