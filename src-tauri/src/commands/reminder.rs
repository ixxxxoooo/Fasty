// @author ixxxxoooo
//! 通用定时提醒命令 — 供插件通过 fasty.reminders.* 调用

use crate::error::AppResult;
use crate::services::reminder_service::{self, ReminderItem};

/// 注册或改期提醒
///
/// # 参数
/// - `plugin_id`: 自动注入的插件 ID
/// - `id`: 插件内唯一提醒 ID
/// - `fire_at`: 触发时间（毫秒时间戳）
/// - `title`: 通知标题
/// - `body`: 通知正文
#[tauri::command]
pub fn reminder_schedule(
    plugin_id: String,
    id: String,
    fire_at: i64,
    title: String,
    body: String,
) -> AppResult<()> {
    reminder_service::schedule(&plugin_id, &id, fire_at, &title, &body)
}

/// 取消提醒
#[tauri::command]
pub fn reminder_cancel(plugin_id: String, id: String) -> AppResult<()> {
    reminder_service::cancel(&plugin_id, &id)
}

/// 列出当前插件未触发提醒
#[tauri::command]
pub fn reminder_list(plugin_id: String) -> AppResult<Vec<ReminderItem>> {
    reminder_service::list_pending(&plugin_id)
}
