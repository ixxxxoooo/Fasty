// @author ixxxxoooo
//! 应用更新命令（宿主内部使用，不对插件开放）

use tauri::AppHandle;

use crate::error::AppResult;
use crate::services::update_service::{self, UpdateState};

/// 读取当前更新状态快照
#[tauri::command]
pub fn update_get_state() -> UpdateState {
    update_service::get_state()
}

/// 手动检查更新（发现新版本且开启自动下载时会接着下载，返回时流程已结束）
#[tauri::command]
pub async fn update_check(app: AppHandle) -> AppResult<UpdateState> {
    log::info!("手动检查更新");
    Ok(update_service::check(&app, false).await)
}

/// 下载已发现的新版本（用户关闭自动下载时由「下载并安装」触发）
#[tauri::command]
pub async fn update_download(app: AppHandle) -> AppResult<UpdateState> {
    log::info!("手动开始下载更新");
    update_service::download(&app).await;
    Ok(update_service::get_state())
}

/// 重启并应用已就绪的更新
#[tauri::command]
pub fn update_apply(app: AppHandle) -> AppResult<()> {
    log::info!("重启应用更新");
    update_service::apply(&app)
}
