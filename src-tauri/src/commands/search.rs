// @author ixxxxoooo
//! 搜索相关 Tauri 命令
//!
//! 所有搜索命令均为异步，通过 spawn_blocking 将 CPU/IO 密集操作
//! 放到后台线程，避免阻塞 Tauri IPC 工作线程。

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
pub async fn search(query: String) -> Result<Vec<SearchItem>, String> {
    tauri::async_runtime::spawn_blocking(move || search_engine::search(&query))
        .await
        .map_err(|e| format!("搜索线程异常: {e}"))
}

/// 搜索本地文件（仅在设置启用时生效）
///
/// # 参数
/// - `query`: 搜索关键词
///
/// # 返回值
/// 文件搜索结果列表
#[tauri::command]
pub async fn search_files(query: String) -> Result<Vec<FileResult>, String> {
    // 先在当前线程快速检查设置，避免不必要的线程调度
    let enabled = settings_service::get_setting("file_search_enabled")
        .map(|v| v == "true")
        .unwrap_or(false);

    if !enabled {
        return Ok(Vec::new());
    }

    tauri::async_runtime::spawn_blocking(move || file_search::search_files(&query, 8))
        .await
        .map_err(|e| format!("文件搜索线程异常: {e}"))
}
