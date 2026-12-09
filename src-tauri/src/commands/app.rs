// @author ixxxxoooo
//! macOS 应用相关 Tauri 命令

use crate::error::AppResult;

/// 打开 macOS 应用
///
/// # 参数
/// - `path`: .app 包路径
///
/// # 返回值
/// 成功 Ok(())，失败返回错误信息
#[tauri::command]
pub fn open_app(path: String) -> AppResult<()> {
    use std::process::Command;

    log::info!("打开应用: {path}");
    Command::new("open")
        .arg(&path)
        .spawn()
        .map_err(|e| format!("启动应用失败: {e}"))?;
    Ok(())
}

/// 获取应用图标（base64 PNG）
///
/// # 参数
/// - `path`: .app 包路径
///
/// # 返回值
/// base64 编码的 PNG 图标，失败返回 None
#[tauri::command]
pub fn get_app_icon(path: String) -> Option<String> {
    crate::services::app_scanner::get_app_icon_base64(&path)
}
