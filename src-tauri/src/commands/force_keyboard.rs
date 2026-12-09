// @author ixxxxoooo
//! 强制键盘相关 Tauri 命令

use crate::error::AppResult;
use crate::services::force_keyboard::{self, KeyboardSource};
use log::info;

/// 列出系统已启用的键盘输入源（设置页下拉）
#[tauri::command]
pub fn list_keyboard_sources() -> Vec<KeyboardSource> {
    info!("list_keyboard_sources: 查询已启用输入源");
    force_keyboard::list_keyboard_sources()
}

/// 按设置立即强制切换（前端搜索框获焦后再调一次，确保 WKWebView 生效）
#[tauri::command]
pub fn apply_force_keyboard() -> AppResult<()> {
    force_keyboard::apply_force_keyboard();
    Ok(())
}
