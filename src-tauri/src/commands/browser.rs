// @author ixxxxoooo
//! 内置浏览器窗口 API — Fasty Browser 官方能力
//! 支持独立 Webview 窗口创建、尺寸记忆、OAuth 弹窗代理、置顶管理与 JavaScript 执行

use crate::services::permission_guard::require_permission;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::process::Command;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{Emitter, Manager};
use tauri::webview::NewWindowResponse;

/// 桌面 Safari UA：降低 Google / OpenAI 等对「内嵌 WebView」的拦截概率
const DESKTOP_SAFARI_UA: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";

/// OAuth 弹窗序号
static BROWSER_POPUP_SEQ: AtomicU64 = AtomicU64::new(1);

/// 是否为第三方登录/授权域名（Google / Apple / Microsoft 等）
fn is_oauth_host(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    h.contains("accounts.google.")
        || h.contains("appleid.apple.")
        || h.contains("login.microsoftonline.")
        || h.contains("login.live.")
        || h.contains("auth0.com")
        || h.contains("okta.com")
        || h.contains("oauth.")
}

/// 用系统默认浏览器打开 URL（macOS `open`）
fn open_in_system_browser(url: &str) {
    let _ = Command::new("open").arg(url).spawn();
}

/// 浏览器窗口配置
#[derive(Debug, Deserialize)]
pub struct BrowserOptions {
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

/// 兼容别名
#[allow(dead_code)]
pub type UbrowserOptions = BrowserOptions;

/// 浏览器窗口信息
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct BrowserInfo {
    /// 窗口 ID
    pub id: String,
    /// 当前 URL
    pub url: String,
}

/// 兼容别名
#[allow(dead_code)]
pub type UbrowserInfo = BrowserInfo;

/// 活跃浏览器窗口映射
static BROWSER_WINDOWS: std::sync::LazyLock<Mutex<HashMap<String, String>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

/// 浏览器窗口置顶状态映射
static BROWSER_PINNED: std::sync::LazyLock<Mutex<HashMap<String, bool>>> =
    std::sync::LazyLock::new(|| Mutex::new(HashMap::new()));

/// 打开内置浏览器窗口
///
/// @param plugin_id 调用方插件 ID
/// @param url 要打开的 URL
/// @param options 窗口配置选项
/// @returns 窗口 ID
#[tauri::command]
pub async fn browser_open(
    plugin_id: Option<String>,
    url: String,
    options: Option<BrowserOptions>,
    app: tauri::AppHandle,
) -> Result<String, String> {
    require_permission(plugin_id.as_deref(), "browser.execute")?;
    let opts = options.unwrap_or(BrowserOptions {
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
                "fbrowser_{}",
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
            BROWSER_PINNED.lock().unwrap().insert(window_id.clone(), true);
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
    // 默认使用桌面 Safari UA，避免 OAuth 把内嵌 WebView 判为不安全浏览器
    let ua = opts
        .user_agent
        .clone()
        .unwrap_or_else(|| DESKTOP_SAFARI_UA.to_string());
    builder = builder.user_agent(&ua);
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
                    let mut pinned_map = BROWSER_PINNED.lock().unwrap();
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
                "open-external" => {
                    // 胶囊：用系统浏览器打开指定 URL
                    let target = nav_url
                        .query_pairs()
                        .find(|(k, _)| k == "url")
                        .map(|(_, v)| v.into_owned())
                        .unwrap_or_default();
                    if !target.is_empty() {
                        open_in_system_browser(&target);
                    }
                    return false;
                }
                "close" => {
                    // 胶囊：彻底销毁窗口并释放资源
                    let _ = destroy_browser_window(&win_id_nav, &app_nav);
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

    // 关键 window.open（OAuth 弹窗）：默认 Deny 会导致 Google 登录白屏
    // 授权域名与其他弹窗一律创建独立子 WebviewWindow（共享 UA），保证登录态可回写
    let app_popup = app.clone();
    let parent_ua = ua.clone();
    builder = builder.on_new_window(move |popup_url, features| {
        let url_str = popup_url.as_str().to_string();
        let host = popup_url.host_str().unwrap_or("");
        let is_oauth = is_oauth_host(host);
        let seq = BROWSER_POPUP_SEQ.fetch_add(1, Ordering::Relaxed);
        let label = if is_oauth {
            format!("fbrowser_oauth_{seq}")
        } else {
            format!("fbrowser_popup_{seq}")
        };
        let title = if is_oauth { "登录授权" } else { "Fasty Browser" };
        let (w, h) = if is_oauth { (520.0, 740.0) } else { (960.0, 720.0) };

        let mut child = tauri::WebviewWindowBuilder::new(
            &app_popup,
            &label,
            tauri::WebviewUrl::External(popup_url.clone()),
        )
        .title(title)
        .inner_size(w, h)
        .center()
        .resizable(true)
        .user_agent(&parent_ua);
        child = child.window_features(features);
        match child.build() {
            Ok(window) => NewWindowResponse::Create { window },
            Err(e) => {
                log::warn!("创建弹窗失败，回退系统浏览器: {e}");
                open_in_system_browser(&url_str);
                NewWindowResponse::Deny
            }
        }
    });

    let webview = builder
        .build()
        .map_err(|e| format!("创建浏览器窗口失败: {e}"))?;

    if initial_pinned {
        let _ = webview.set_always_on_top(true);
    }
    BROWSER_PINNED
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
                    // 同时发出新旧两种事件名，保障向前/后兼容
                    let _ = app_resize.emit("browser-resized", payload.clone());
                    let _ = app_resize.emit("ubrowser-resized", payload);
                }
                _ => {}
            }
        });
    }

    BROWSER_WINDOWS
        .lock()
        .unwrap()
        .insert(window_id.clone(), url.clone());

    Ok(window_id)
}

/// 在指定浏览器窗口中导航到新 URL
#[tauri::command]
pub async fn browser_navigate(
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

/// 清理浏览器窗口注册表（关闭或销毁后调用）
fn cleanup_browser_registry(id: &str) {
    BROWSER_WINDOWS.lock().unwrap().remove(id);
    BROWSER_PINNED.lock().unwrap().remove(id);
}

/// 强制销毁浏览器窗口（绕过 hide_on_close，供性能监控等管理入口使用）
pub fn destroy_browser_window(id: &str, app: &tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(id) {
        window
            .destroy()
            .map_err(|e| format!("销毁窗口失败: {e}"))?;
    }
    cleanup_browser_registry(id);
    Ok(())
}

/// 兼容别名
#[allow(dead_code)]
pub fn destroy_ubrowser_window(id: &str, app: &tauri::AppHandle) -> Result<(), String> {
    destroy_browser_window(id, app)
}

/// 查询浏览器窗口当前 URL（若在注册表中）
pub fn lookup_browser_url(id: &str) -> Option<String> {
    BROWSER_WINDOWS.lock().ok()?.get(id).cloned()
}

/// 兼容别名
#[allow(dead_code)]
pub fn lookup_ubrowser_url(id: &str) -> Option<String> {
    lookup_browser_url(id)
}

/// 关闭浏览器窗口
#[tauri::command]
pub fn browser_close(id: String, app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(&id) {
        window.close().map_err(|e| format!("关闭窗口失败: {e}"))?;
    }
    cleanup_browser_registry(&id);
    Ok(())
}

/// 设置浏览器窗口大小
#[tauri::command]
pub fn browser_set_size(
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
pub async fn browser_eval(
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
pub fn browser_show(id: String, app: tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window(&id)
        .ok_or_else(|| format!("浏览器窗口不存在: {id}"))?;
    window.show().map_err(|e| format!("显示窗口失败: {e}"))
}

/// 隐藏浏览器窗口
#[tauri::command]
pub fn browser_hide(id: String, app: tauri::AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window(&id)
        .ok_or_else(|| format!("浏览器窗口不存在: {id}"))?;
    window.hide().map_err(|e| format!("隐藏窗口失败: {e}"))
}

/// 列出所有活跃的浏览器窗口（返回窗口 ID + URL）
#[tauri::command]
pub fn browser_list() -> Vec<BrowserInfo> {
    BROWSER_WINDOWS
        .lock()
        .unwrap()
        .iter()
        .map(|(id, url)| BrowserInfo {
            id: id.clone(),
            url: url.clone(),
        })
        .collect()
}

/// 设置浏览器窗口置顶
#[tauri::command]
pub fn browser_set_always_on_top(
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
    BROWSER_PINNED.lock().unwrap().insert(id, flag);
    let _ = window.eval(&format!(
        "window.__fasty_set_pinned && window.__fasty_set_pinned({});",
        flag
    ));
    Ok(())
}

// ───────────────────────────── 兼容旧版 ubrowser_* 命令别名 ──────────────────────────────

#[tauri::command]
pub async fn ubrowser_open(
    plugin_id: Option<String>,
    url: String,
    options: Option<BrowserOptions>,
    app: tauri::AppHandle,
) -> Result<String, String> {
    browser_open(plugin_id, url, options, app).await
}

#[tauri::command]
pub async fn ubrowser_navigate(
    id: String,
    url: String,
    app: tauri::AppHandle,
) -> Result<(), String> {
    browser_navigate(id, url, app).await
}

#[tauri::command]
pub fn ubrowser_close(id: String, app: tauri::AppHandle) -> Result<(), String> {
    browser_close(id, app)
}

#[tauri::command]
pub fn ubrowser_set_size(
    id: String,
    width: f64,
    height: f64,
    app: tauri::AppHandle,
) -> Result<(), String> {
    browser_set_size(id, width, height, app)
}

#[tauri::command]
pub async fn ubrowser_eval(
    plugin_id: Option<String>,
    id: String,
    script: String,
    app: tauri::AppHandle,
) -> Result<(), String> {
    browser_eval(plugin_id, id, script, app).await
}

#[tauri::command]
pub fn ubrowser_show(id: String, app: tauri::AppHandle) -> Result<(), String> {
    browser_show(id, app)
}

#[tauri::command]
pub fn ubrowser_hide(id: String, app: tauri::AppHandle) -> Result<(), String> {
    browser_hide(id, app)
}

#[tauri::command]
pub fn ubrowser_list() -> Vec<BrowserInfo> {
    browser_list()
}

#[tauri::command]
pub fn ubrowser_set_always_on_top(
    id: String,
    flag: bool,
    app: tauri::AppHandle,
) -> Result<(), String> {
    browser_set_always_on_top(id, flag, app)
}
