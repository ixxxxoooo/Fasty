// @author ygw
//! 搜索相关 Tauri 命令

use crate::models::{FileResult, SearchItem};
use crate::services::{file_search, search_engine, settings_service};

/// 执行全局搜索（插件 + 应用 + 设置）
///
/// # 参数
/// - `query`: 搜索关键词
///
/// # 返回值
/// 匹配的搜索结果列表
#[tauri::command]
pub fn search(query: String) -> Vec<SearchItem> {
    search_engine::search(&query)
}

/// 搜索本地文件（仅在设置启用时生效）
///
/// # 参数
/// - `query`: 搜索关键词
///
/// # 返回值
/// 文件搜索结果列表
#[tauri::command]
pub fn search_files(query: String) -> Vec<FileResult> {
    let enabled = settings_service::get_setting("file_search_enabled")
        .map(|v| v == "true")
        .unwrap_or(false);

    if !enabled {
        return Vec::new();
    }

    file_search::search_files(&query, 10)
}
