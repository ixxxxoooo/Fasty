// @author ixxxxoooo
//! 内置浏览器窗口 API — 对标 uTools ubrowser

use crate::services::permission_guard::require_permission;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{Emitter, Manager};

/// 浏览器窗口配置
#[derive(Debug, Deserialize)]
pub struct UbrowserOptions {
    /// 窗口 ID（若指定，复用已有窗口或以此为 ID，防止重复创建）
    pub id: Option<String>,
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
    /// 是否屏幕居中（默认 true）
    pub center: Option<bool>,
    /// 点击关闭时是否仅隐藏窗口保活（默认 false）
    pub hide_on_close: Option<bool>,
    /// 自定义 User-Agent
    pub user_agent: Option<String>,
    /// 初始化注入脚本（在页面加载前注入）
    pub initialization_script: Option<String>,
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

/// 浏览器窗口置顶状态映射
static UBROWSER_PINNED: std::sync::LazyLock<Mutex<HashMap<String, bool>>> =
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
        id: None,
        width: None,
        height: None,
        title: None,
        visible: None,
        always_on_top: None,
        resizable: None,
        center: None,
        hide_on_close: None,
        user_agent: None,
        initialization_script: None,
    });

    let window_id = opts
        .id
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            format!(
                "ubrowser_{}",
                uuid::Uuid::new_v4().to_string().split('-').next().unwrap_or("0")
            )
        });

    // 如果指定了固定窗口 ID 且该窗口已被创建，则直接激活唤醒该窗口
    if let Some(existing_win) = app.get_webview_window(&window_id) {
        let _ = existing_win.show();
        let _ = existing_win.set_focus();
        // 复用窗口时同步记忆尺寸（逻辑像素）
        if let (Some(w), Some(h)) = (opts.width, opts.height) {
            let _ = existing_win.set_size(tauri::Size::Logical(tauri::LogicalSize {
                width: w,
                height: h,
            }));
        }
        if opts.always_on_top.unwrap_or(false) {
            let _ = existing_win.set_always_on_top(true);
            UBROWSER_PINNED.lock().unwrap().insert(window_id.clone(), true);
        }
        return Ok(window_id);
    }

    let width = opts.width.unwrap_or(1024.0);
    let height = opts.height.unwrap_or(768.0);
    let title = opts.title.unwrap_or_else(|| "Fasty Browser".into());
    let initial_pinned = opts.always_on_top.unwrap_or(false);

    let mut builder = tauri::WebviewWindowBuilder::new(
        &app,
        &window_id,
        tauri::WebviewUrl::External(url.parse().map_err(|e| format!("无效的 URL: {e}"))?),
    )
    .title(&title)
    .inner_size(width, height)
    .resizable(opts.resizable.unwrap_or(true))
    .visible(opts.visible.unwrap_or(true));

    if opts.center.unwrap_or(true) {
        builder = builder.center();
    }
    if let Some(ua) = &opts.user_agent {
        builder = builder.user_agent(ua);
    }
    if let Some(script) = &opts.initialization_script {
        builder = builder.initialization_script(script);
    }

    let app_nav = app.clone();
    let win_id_nav = window_id.clone();
    builder = builder.on_navigation(move |nav_url| {
        let url_str = nav_url.as_str();
        if url_str.starts_with("fasty://action/") {
            let action = &url_str["fasty://action/".len()..];
            let action_clean = action.split('?').next().unwrap_or("").trim_end_matches('/');
            match action_clean {
                "pin" => {
                    let mut pinned_map = UBROWSER_PINNED.lock().unwrap();
                    let current = *pinned_map.get(&win_id_nav).unwrap_or(&false);
                    let new_val = !current;
                    pinned_map.insert(win_id_nav.clone(), new_val);
                    drop(pinned_map);
                    if let Some(w) = app_nav.get_webview_window(&win_id_nav) {
                        let _ = w.set_always_on_top(new_val);
                        let _ = w.eval(&format!(
                            "window.__fasty_set_pinned && window.__fasty_set_pinned({});",
                            new_val
                        ));
                    }
                    return false;
                }
                action_name if action_name.starts_with("settings") => {
                    let target_plugin = if let Some(query) = nav_url.query() {
                        query
                            .split('&')
                            .find_map(|pair| {
                                let mut parts = pair.split('=');
                                if parts.next() == Some("plugin") {
                                    parts.next().map(|v| v.to_string())
                                } else {
                                    None
                                }
                            })
                            .unwrap_or_else(|| "ai-portal".to_string())
                    } else {
                        "ai-portal".to_string()
                    };
                    crate::show_window(&app_nav);
                    let nav_payload = format!("plugin:{target_plugin}:settings");
                    let _ = app_nav.emit_to("launcher", "navigate", nav_payload);
                    return false;
                }
                _ => return false,
            }
        }
        true
    });

    let webview = builder
        .build()
        .map_err(|e| format!("创建浏览器窗口失败: {e}"))?;

    if initial_pinned {
        let _ = webview.set_always_on_top(true);
    }
    UBROWSER_PINNED
        .lock()
        .unwrap()
        .insert(window_id.clone(), initial_pinned);

    // 关闭保活 + 尺寸变更事件（供前端按窗口记忆宽高）
    {
        let hide_on_close = opts.hide_on_close.unwrap_or(false);
        let w = webview.clone();
        let app_resize = app.clone();
        let win_id_resize = window_id.clone();
        webview.on_window_event(move |event| {
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } if hide_on_close => {
                    api.prevent_close();
                    let _ = w.hide();
                }
                tauri::WindowEvent::Resized(size) => {
                    let scale = w.scale_factor().unwrap_or(1.0) as f64;
                    if scale <= 0.0 {
                        return;
                    }
                    let width = (size.width as f64 / scale).round();
                    let height = (size.height as f64 / scale).round();
                    let payload = serde_json::json!({
                        "id": win_id_resize,
                        "width": width,
                        "height": height,
                    });
                    let _ = app_resize.emit("ubrowser-resized", payload);
                }
                _ => {}
            }
        });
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
    UBROWSER_PINNED.lock().unwrap().remove(&id);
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
        .map_err(|e| format!("设置置顶失败: {e}"))?;
    UBROWSER_PINNED.lock().unwrap().insert(id, flag);
    let _ = window.eval(&format!(
        "window.__fasty_set_pinned && window.__fasty_set_pinned({});",
        flag
    ));
    Ok(())
}
