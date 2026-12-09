// @author ixxxxoooo
//! 网页快开命令 — 同步索引 / 执行搜索 / 列出条目

use crate::error::AppResult;
use crate::services::web_quick::{self, WebQuickFeature};

/// 列出当前网页快开条目
#[tauri::command]
pub fn list_web_quick_features() -> Vec<WebQuickFeature> {
    web_quick::get_features()
}

/// 从前端保存后同步缓存与搜索索引
#[tauri::command]
pub fn sync_web_quick_features() -> AppResult<usize> {
    web_quick::sync_search_index();
    Ok(web_quick::get_features().len())
}

/// 执行快开（快捷键 / mainHide）
///
/// # 参数
/// - `feature_id`: 条目 ID
/// - `query`: 可选搜索关键字；空则读剪贴板
#[tauri::command]
pub fn web_quick_run(feature_id: String, query: Option<String>) -> AppResult<String> {
    web_quick::run(&feature_id, query.as_deref())
}
