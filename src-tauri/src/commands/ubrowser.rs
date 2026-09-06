// @author ixxxxoooo
//! 内置浏览器窗口 API — 对标 uTools ubrowser

use crate::services::permission_guard::require_permission;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::Manager;

/// 浏览器窗口配置
#[derive(Debug, Deserialize)]
pub struct UbrowserOptions {
    /// 窗口宽度（默认 1024）
    pub width: Option<f64>,
    /// 窗口高度（默认 768）
    pub height: Option<f64>,
    /// 窗口标题
    pub title: Option<String>,
    /// 是否显示（默认 true）
    pub visible: Option<bool>,
    /// 是否置顶
    pub always_on_top: Option<bool>,
    /// 是否可调整大小（默认 true）
    pub resizable: Option<bool>,
}

/// 浏览器窗口信息
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct UbrowserInfo {
    /// 窗口 ID
    pub id: String,
    /// 当前 URL
    pub url: String,
}

/// 活跃浏览器窗口映射
static UBROWSER_WINDOWS: std::sync::LazyLock<Mutex<HashMap<String, String>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

/// 打开内置浏览器窗口
///
/// @param plugin_id 调用方插件 ID
/// @param url 要打开的 URL
/// @param options 窗口配置选项
/// @returns 窗口 ID
#[tauri::command]
pub async fn ubrowser_open(
    plugin_id: Option<String>,
    url: String,
    options: Option<UbrowserOptions>,
    app: tauri::AppHandle,
) -> Result<String, String> {
    require_permission(plugin_id.as_deref(), "browser.execute")?;
    let opts = options.unwrap_or(UbrowserOptions {
        width: None,
        height: None,
        title: None,
        visible: None,
        always_on_top: None,
        resizable: None,
    });

    let window_id = format!(
        "ubrowser_{}",
        uuid::Uuid::new_v4().to_string().split('-').next().unwrap_or("0")
    );

    let width = opts.width.unwrap_or(1024.0);
    let height = opts.height.unwrap_or(768.0);
    let title = opts.title.unwrap_or_else(|| "Fasty Browser".into());

    let webview = tauri::WebviewWindowBuilder::new(
        &app,
        &window_id,
        tauri::WebviewUrl::External(url.parse().map_err(|e| format!("无效的 URL: {e}"))?),
    )
    .title(&title)
    .inner_size(width, height)
    .resizable(opts.resizable.unwrap_or(true))
    .visible(opts.visible.unwrap_or(true))
    .build()
    .map_err(|e| format!("创建浏览器窗口失败: {e}"))?;

    if opts.always_on_top.unwrap_or(false) {
        let _ = webview.set_always_on_top(true);
    }

    UBROWSER_WINDOWS
        .lock()
        .unwrap()
        .insert(window_id.clone(), url.clone());

    Ok(window_id)
}

/// 在指定浏览器窗口中导航到新 URL
#[tauri::command]
pub async fn ubrowser_navigate(
    id: String,
    url: String,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let window = app
        .get_webview_window(&id)
        .ok_or_else(|| format!("浏览器窗口不存在: {id}"))?;

    window
        .navigate(url.parse().map_err(|e| format!("无效的 URL: {e}"))?)
        .map_err(|e| format!("导航失败: {e}"))
}

/// 关闭浏览器窗口
#[tauri::command]
pub fn ubrowser_close(id: String, app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(&id) {
        window.close().map_err(|e| format!("关闭窗口失败: {e}"))?;
    }
    UBROWSER_WINDOWS.lock().unwrap().remove(&id);
    Ok(())
}

/// 设置浏览器窗口大小
#[tauri::command]
pub fn ubrowser_set_size(
    id: String,
    width: f64,
    height: f64,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let window = app
        .get_webview_window(&id)
        .ok_or_else(|| format!("浏览器窗口不存在: {id}"))?;
    window
        .set_size(tauri::Size::Logical(tauri::LogicalSize { width, height }))
        .map_err(|e| format!("设置窗口大小失败: {e}"))
}

/// 在浏览器窗口中执行 JavaScript
#[tauri::command]
pub async fn ubrowser_eval(
    plugin_id: Option<String>,
    id: String,
    script: String,
    app: tauri::AppHandle,
) -> Result<(), String> {
    require_permission(plugin_id.as_deref(), "browser.execute")?;
    let window = app
        .get_webview_window(&id)
        .ok_or_else(|| format!("浏览器窗口不存在: {id}"))?;
    window
        .eval(&script)
        .map_err(|e| format!("执行 JS 失败: {e}"))
}

/// 显示浏览器窗口
#[tauri::command]
pub fn ubrowser_show(id: String, app: tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window(&id)
        .ok_or_else(|| format!("浏览器窗口不存在: {id}"))?;
    window.show().map_err(|e| format!("显示窗口失败: {e}"))
}

/// 隐藏浏览器窗口
#[tauri::command]
pub fn ubrowser_hide(id: String, app: tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window(&id)
        .ok_or_else(|| format!("浏览器窗口不存在: {id}"))?;
    window.hide().map_err(|e| format!("隐藏窗口失败: {e}"))
}

/// 列出所有活跃的浏览器窗口（返回窗口 ID + URL）
#[tauri::command]
pub fn ubrowser_list() -> Vec<UbrowserInfo> {
    UBROWSER_WINDOWS
        .lock()
        .unwrap()
        .iter()
        .map(|(id, url)| UbrowserInfo {
            id: id.clone(),
            url: url.clone(),
        })
        .collect()
}

/// 设置浏览器窗口置顶
#[tauri::command]
pub fn ubrowser_set_always_on_top(
    id: String,
    flag: bool,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let window = app
        .get_webview_window(&id)
        .ok_or_else(|| format!("浏览器窗口不存在: {id}"))?;
    window
        .set_always_on_top(flag)
        .map_err(|e| format!("设置置顶失败: {e}"))
}
