// @author ixxxxoooo
//! 通用定时提醒服务 — 插件注册，宿主到点发送系统通知
//!
//! 系统不解读插件业务数据；只执行已注册的 (plugin_id, reminder_id, fire_at, title, body)。

use crate::error::AppResult;
use crate::services::lock_util::LockRecover;
use crate::storage::database;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

/// 提醒扫描间隔（毫秒）
const REMINDER_TICK_MS: u64 = 5_000;

/// 单条提醒（对外列表）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReminderItem {
    pub id: String,
    pub fire_at: i64,
    pub title: String,
    pub body: String,
}

/// 到期待触发条目（内部）
struct DueReminder {
    plugin_id: String,
    reminder_id: String,
    fire_at: i64,
    title: String,
    body: String,
}

static APP_HANDLE: OnceLock<Mutex<Option<AppHandle>>> = OnceLock::new();
static WORKER_STARTED: AtomicBool = AtomicBool::new(false);

fn app_handle_slot() -> &'static Mutex<Option<AppHandle>> {
    APP_HANDLE.get_or_init(|| Mutex::new(None))
}

/// 注册 / 改期提醒（同 id 覆盖）
pub fn schedule(
    plugin_id: &str,
    reminder_id: &str,
    fire_at: i64,
    title: &str,
    body: &str,
) -> AppResult<()> {
    if plugin_id.trim().is_empty() || reminder_id.trim().is_empty() {
        return Err("pluginId 与 id 不能为空".into());
    }
    database::execute(
        "INSERT INTO reminders (plugin_id, reminder_id, fire_at, title, body, fired, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, datetime('now'))
         ON CONFLICT(plugin_id, reminder_id) DO UPDATE SET
           fire_at = excluded.fire_at,
           title = excluded.title,
           body = excluded.body,
           fired = 0,
           updated_at = datetime('now')",
        &[
            &plugin_id as &dyn rusqlite::ToSql,
            &reminder_id,
            &fire_at,
            &title,
            &body,
        ],
    )
    .map_err(|e| format!("注册提醒失败: {e}"))?;
    Ok(())
}

/// 取消未触发（或已触发）提醒
pub fn cancel(plugin_id: &str, reminder_id: &str) -> AppResult<()> {
    database::execute(
        "DELETE FROM reminders WHERE plugin_id = ?1 AND reminder_id = ?2",
        &[&plugin_id as &dyn rusqlite::ToSql, &reminder_id],
    )
    .map_err(|e| format!("取消提醒失败: {e}"))?;
    Ok(())
}

/// 列出当前插件未触发提醒
pub fn list_pending(plugin_id: &str) -> AppResult<Vec<ReminderItem>> {
    Ok(database::query(
        "SELECT reminder_id, fire_at, title, body FROM reminders
         WHERE plugin_id = ?1 AND fired = 0
         ORDER BY fire_at ASC",
        &[&plugin_id as &dyn rusqlite::ToSql],
        |row| {
            Ok(ReminderItem {
                id: row.get(0)?,
                fire_at: row.get(1)?,
                title: row.get(2)?,
                body: row.get(3)?,
            })
        },
    )
    .map_err(|e| format!("查询提醒失败: {e}"))?)
}

/// 查询到期未触发项
fn list_due(now_ms: i64) -> AppResult<Vec<DueReminder>> {
    Ok(database::query(
        "SELECT plugin_id, reminder_id, fire_at, title, body FROM reminders
         WHERE fired = 0 AND fire_at <= ?1
         ORDER BY fire_at ASC
         LIMIT 50",
        &[&now_ms as &dyn rusqlite::ToSql],
        |row| {
            Ok(DueReminder {
                plugin_id: row.get(0)?,
                reminder_id: row.get(1)?,
                fire_at: row.get(2)?,
                title: row.get(3)?,
                body: row.get(4)?,
            })
        },
    )
    .map_err(|e| format!("查询到期提醒失败: {e}"))?)
}

/// 标记已触发
fn mark_fired(plugin_id: &str, reminder_id: &str) -> AppResult<()> {
    database::execute(
        "UPDATE reminders SET fired = 1, updated_at = datetime('now')
         WHERE plugin_id = ?1 AND reminder_id = ?2",
        &[&plugin_id as &dyn rusqlite::ToSql, &reminder_id],
    )
    .map_err(|e| format!("标记提醒已触发失败: {e}"))?;
    Ok(())
}

/// 发送通知并广播事件
fn fire_one(app: &AppHandle, item: &DueReminder) {
    let notification_id = item.reminder_id.clone();
    let title = if item.title.is_empty() {
        "Reminder".to_string()
    } else {
        item.title.clone()
    };

    if let Err(e) = crate::commands::system::show_notification_with_id(
        title,
        item.body.clone(),
        notification_id.clone(),
        Some(item.plugin_id.clone()),
        app.clone(),
    ) {
        log::warn!(
            "发送提醒通知失败 [{}:{}]: {e}",
            item.plugin_id,
            item.reminder_id
        );
        return;
    }

    if let Err(e) = mark_fired(&item.plugin_id, &item.reminder_id) {
        log::warn!("标记提醒已触发失败: {e}");
        return;
    }

    let _ = app.emit(
        "reminder-fired",
        serde_json::json!({
            "pluginId": item.plugin_id,
            "id": item.reminder_id,
            "fireAt": item.fire_at,
        }),
    );
}

/// 扫描并触发到期提醒
fn tick(app: &AppHandle) {
    let now = chrono_now_ms();
    let due = match list_due(now) {
        Ok(v) => v,
        Err(e) => {
            log::warn!("提醒扫描失败: {e}");
            return;
        }
    };
    for item in due {
        fire_one(app, &item);
    }
}

fn chrono_now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// 启动提醒调度线程（幂等）
pub fn init_reminder_service(handle: AppHandle) {
    {
        let mut slot = app_handle_slot().lock_or_recover();
        *slot = Some(handle.clone());
    }

    if WORKER_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }

    std::thread::Builder::new()
        .name("fasty-reminders".into())
        .spawn(move || {
            log::info!("提醒调度线程已启动");
            loop {
                if let Some(app) = app_handle_slot()
                    .lock()
                    .ok()
                    .and_then(|g| g.clone())
                {
                    tick(&app);
                }
                std::thread::sleep(Duration::from_millis(REMINDER_TICK_MS));
            }
        })
        .expect("无法启动提醒调度线程");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reminder_item_serializes_camel_case() {
        let item = ReminderItem {
            id: "todo-1".into(),
            fire_at: 123,
            title: "t".into(),
            body: "b".into(),
        };
        let json = serde_json::to_value(&item).unwrap();
        assert_eq!(json["id"], "todo-1");
        assert_eq!(json["fireAt"], 123);
    }
}
