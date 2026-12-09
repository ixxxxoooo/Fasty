// @author ixxxxoooo
//! 系统控制命令 — 同步搜索索引 / 打开自动化设置

use crate::error::AppResult;
use crate::services::system_control_index;

/// 根据 pluginData.disabledCommands 同步搜索索引
#[tauri::command]
pub fn sync_system_control_features() -> AppResult<usize> {
    system_control_index::sync_search_index();
    Ok(system_control_index::load_disabled_commands().len())
}

/// 打开 macOS「隐私与安全性 → 自动化」设置
#[tauri::command]
pub fn open_automation_settings() -> AppResult<()> {
    system_control_index::open_automation_settings()
}
