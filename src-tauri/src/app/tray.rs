// @author ixxxxoooo
//! 系统托盘 — 模板图标、原生菜单与点击行为
//!
//! 菜单（macOS 经典样式）：
//! 打开 Fasty / 最近使用 ▸ / 剪贴板历史 / 截图 ▸ / 暂停剪贴板记录 / 切换深色模式 /
//! 偏好设置… / 检查更新… / 关于 Fasty / 重新启动 / 退出 Fasty

use super::tray_panel;
use super::window::{show_window, toggle_window};
use crate::models::SearchItem;
use crate::services::{clipboard_service, settings_service, shortcut_service, update_service};
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Listener};

/// 托盘图标固定 ID（退出时按此 ID 移除，避免进程已死图标残留）
const TRAY_ID: &str = "fasty_tray";

/// 菜单项 ID
const ID_SHOW: &str = "show";
const ID_CLIPBOARD: &str = "clipboard-history";
const ID_SHOT_AREA: &str = "shot-area";
const ID_SHOT_FULL: &str = "shot-fullscreen";
const ID_SHOT_WINDOW: &str = "shot-window";
const ID_PAUSE_CLIPBOARD: &str = "pause-clipboard";
const ID_DARK_MODE: &str = "dark-mode";
const ID_SETTINGS: &str = "settings";
const ID_UPDATE: &str = "check-update";
const ID_ABOUT: &str = "about";
const ID_RECENT_EMPTY: &str = "recent-empty";
/// 最近使用菜单项 ID 前缀（后接插件 ID）
const RECENT_PREFIX: &str = "recent:";
/// 托盘「最近使用」子菜单最多展示条数
const MAX_TRAY_RECENT: usize = 5;
const ID_RESTART: &str = "restart";
const ID_QUIT: &str = "quit";

/// 托盘模板图（18pt 单色，@2x 36px）：正常 / 剪贴板记录已暂停
const TRAY_ICON_NORMAL: &[u8] = include_bytes!("../../icons/tray-template.png");
const TRAY_ICON_PAUSED: &[u8] = include_bytes!("../../icons/tray-template-paused.png");

/// 托盘菜单文案（跟随应用语言）
struct TrayLabels {
    show: &'static str,
    clipboard: &'static str,
    screenshot: &'static str,
    shot_area: &'static str,
    shot_full: &'static str,
    shot_window: &'static str,
    pause_clipboard: &'static str,
    resume_clipboard: &'static str,
    dark_mode: &'static str,
    settings: &'static str,
    update: &'static str,
    about: &'static str,
    recent: &'static str,
    recent_empty: &'static str,
    restart: &'static str,
    quit: &'static str,
    tooltip: &'static str,
}

const LABELS_ZH: TrayLabels = TrayLabels {
    show: "打开 Fasty",
    clipboard: "剪贴板历史",
    screenshot: "截图",
    shot_area: "区域截图",
    shot_full: "全屏截图",
    shot_window: "窗口截图",
    pause_clipboard: "暂停剪贴板记录",
    resume_clipboard: "恢复剪贴板记录",
    dark_mode: "切换深色模式",
    settings: "偏好设置…",
    update: "检查更新…",
    about: "关于 Fasty",
    recent: "最近使用",
    recent_empty: "暂无最近使用",
    restart: "重新启动",
    quit: "退出 Fasty",
    tooltip: "Fasty",
};

const LABELS_EN: TrayLabels = TrayLabels {
    show: "Open Fasty",
    clipboard: "Clipboard History",
    screenshot: "Screenshot",
    shot_area: "Capture Area",
    shot_full: "Capture Full Screen",
    shot_window: "Capture Window",
    pause_clipboard: "Pause Clipboard Recording",
    resume_clipboard: "Resume Clipboard Recording",
    dark_mode: "Toggle Dark Mode",
    settings: "Preferences…",
    update: "Check for Updates…",
    about: "About Fasty",
    recent: "Recent",
    recent_empty: "No recent items",
    restart: "Restart",
    quit: "Quit Fasty",
    tooltip: "Fasty",
};

/// 按应用语言设置选择文案；未设置时默认中文
fn labels() -> &'static TrayLabels {
    match settings_service::get_setting("language").as_deref() {
        Some(lang) if lang.starts_with("en") => &LABELS_EN,
        _ => &LABELS_ZH,
    }
}

/// 剪贴板记录当前是否开启
fn clipboard_enabled() -> bool {
    settings_service::get_setting("clipboard_enabled")
        .map(|v| v == "true")
        .unwrap_or(true)
}

/// 载入托盘模板图；失败时返回 None，由调用方降级
fn load_tray_icon(paused: bool) -> Option<Image<'static>> {
    let bytes = if paused { TRAY_ICON_PAUSED } else { TRAY_ICON_NORMAL };
    match Image::from_bytes(bytes) {
        Ok(icon) => Some(icon),
        Err(e) => {
            log::warn!("托盘模板图解码失败: {e}");
            None
        }
    }
}

/// 移除系统托盘图标（退出 / 重启前调用）
pub(crate) fn remove_tray(app: &tauri::AppHandle) {
    if let Some(tray) = app.remove_tray_by_id(TRAY_ID) {
        // 显式 drop，尽快从 macOS 状态栏摘掉
        drop(tray);
        log::info!("系统托盘已移除");
    }
}

/// 同步「剪贴板记录」状态到托盘：菜单项文案 + 图标
fn apply_clipboard_state(app: &tauri::AppHandle, item: &MenuItem<tauri::Wry>, enabled: bool) {
    let text = if enabled {
        labels().pause_clipboard
    } else {
        labels().resume_clipboard
    };
    if let Err(e) = item.set_text(text) {
        log::warn!("更新托盘菜单文案失败: {e}");
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Some(icon) = load_tray_icon(!enabled) {
            let _ = tray.set_icon(Some(icon));
            let _ = tray.set_icon_as_template(true);
        }
    }
}

/// 菜单项触发：暂停 / 恢复剪贴板记录（持久化 + 启停监听 + 广播给前端设置 store）
fn toggle_clipboard_recording(app: &tauri::AppHandle) {
    let next = !clipboard_enabled();
    let value = if next { "true" } else { "false" };
    settings_service::set_setting("clipboard_enabled", value);
    clipboard_service::set_monitor_enabled(next);
    let payload = serde_json::json!({ "key": "clipboard_enabled", "value": value });
    if let Err(e) = app.emit("setting-changed", payload) {
        log::warn!("广播剪贴板开关变更失败: {e}");
    }
}

/// 唤起主窗口并导航到设置页（payload 形如 `settings` / `settings:about`）
fn open_settings_tab(app: &tauri::AppHandle, payload: &str) {
    show_window(app);
    let _ = app.emit_to("launcher", "navigate", payload);
}

/// 读取最近使用的插件条目（仅取插件类，最多 MAX_TRAY_RECENT 条，按插件去重）
fn recent_plugin_items() -> Vec<SearchItem> {
    let raw = settings_service::get_setting("recent_usage").unwrap_or_default();
    if raw.is_empty() {
        return Vec::new();
    }
    let items: Vec<SearchItem> = match serde_json::from_str(&raw) {
        Ok(items) => items,
        Err(e) => {
            log::warn!("解析最近使用记录失败: {e}");
            return Vec::new();
        }
    };
    let mut seen = std::collections::HashSet::new();
    items
        .into_iter()
        .filter(|item| item.item_type == "plugin")
        .filter(|item| match item.plugin_id.as_deref() {
            Some(pid) => seen.insert(pid.to_string()),
            None => false,
        })
        .take(MAX_TRAY_RECENT)
        .collect()
}

/// 重建「最近使用」子菜单内容
fn refresh_recent_menu(app: &tauri::AppHandle, submenu: &Submenu<tauri::Wry>) {
    if let Ok(old_items) = submenu.items() {
        for item in old_items {
            let _ = submenu.remove(&item);
        }
    }
    let recents = recent_plugin_items();
    if recents.is_empty() {
        if let Ok(empty) = MenuItem::with_id(app, ID_RECENT_EMPTY, labels().recent_empty, false, None::<&str>) {
            let _ = submenu.append(&empty);
        }
        return;
    }
    for item in recents {
        let Some(pid) = item.plugin_id.as_deref() else { continue };
        let id = format!("{RECENT_PREFIX}{pid}");
        match MenuItem::with_id(app, id, &item.title, true, None::<&str>) {
            Ok(entry) => {
                let _ = submenu.append(&entry);
            }
            Err(e) => log::warn!("创建最近使用菜单项失败: {e}"),
        }
    }
}

/// 「检查更新」：更新已就绪则直接重启应用；否则打开「关于」页并开始检查
fn handle_update_click(app: &tauri::AppHandle) {
    if update_service::is_ready() {
        if let Err(e) = update_service::apply(app) {
            log::warn!("应用更新失败: {e}");
        }
        return;
    }
    open_settings_tab(app, "settings:about");
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        update_service::check(&handle, false).await;
    });
}

/// 处理托盘菜单点击
fn handle_menu_event(app: &tauri::AppHandle, id: &str) {
    log::info!("托盘菜单点击: {id}");
    match id {
        ID_SHOW => show_window(app),
        ID_CLIPBOARD => shortcut_service::execute_main_hide(app, "clipboard-history", "history"),
        ID_SHOT_AREA => shortcut_service::execute_main_hide(app, "screenshot", "area"),
        ID_SHOT_FULL => shortcut_service::execute_main_hide(app, "screenshot", "fullscreen"),
        ID_SHOT_WINDOW => shortcut_service::execute_main_hide(app, "screenshot", "window"),
        ID_PAUSE_CLIPBOARD => toggle_clipboard_recording(app),
        ID_DARK_MODE => shortcut_service::execute_main_hide(app, "theme-switch", "toggle"),
        ID_SETTINGS => open_settings_tab(app, "settings"),
        ID_ABOUT => open_settings_tab(app, "settings:about"),
        ID_UPDATE => handle_update_click(app),
        other if other.starts_with(RECENT_PREFIX) => {
            let plugin_id = &other[RECENT_PREFIX.len()..];
            show_window(app);
            let _ = app.emit_to("launcher", "navigate", format!("plugin:{plugin_id}"));
        }
        ID_RESTART => {
            remove_tray(app);
            app.restart();
        }
        ID_QUIT => {
            remove_tray(app);
            app.exit(0);
        }
        _ => {}
    }
}

/// 监听前端广播的设置变更：同步托盘的「剪贴板记录」状态，并在最近使用变化时刷新子菜单
fn watch_settings(app: &tauri::App, pause_item: MenuItem<tauri::Wry>, recent_menu: Submenu<tauri::Wry>) {
    let handle = app.handle().clone();
    app.listen("setting-changed", move |event| {
        let Ok(value) = serde_json::from_str::<serde_json::Value>(event.payload()) else {
            return;
        };
        match value.get("key").and_then(|k| k.as_str()) {
            Some("clipboard_enabled") => {
                let enabled = value.get("value").and_then(|v| v.as_str()) == Some("true");
                apply_clipboard_state(&handle, &pause_item, enabled);
            }
            Some("recent_usage") => refresh_recent_menu(&handle, &recent_menu),
            _ => {}
        }
    });
}

/// 构建结果：菜单本体 + 需要后续动态更新的菜单项
struct TrayMenu {
    menu: Menu<tauri::Wry>,
    pause_item: MenuItem<tauri::Wry>,
    recent_menu: Submenu<tauri::Wry>,
}

/// 构建托盘菜单，同时返回需要动态更新的菜单项（剪贴板开关、最近使用）
fn build_menu(
    app: &tauri::App,
    text: &TrayLabels,
) -> Result<TrayMenu, Box<dyn std::error::Error>> {
    let show = MenuItem::with_id(app, ID_SHOW, text.show, true, None::<&str>)?;
    let recent_menu = Submenu::with_items(app, text.recent, true, &[])?;
    refresh_recent_menu(app.handle(), &recent_menu);
    let clipboard = MenuItem::with_id(app, ID_CLIPBOARD, text.clipboard, true, None::<&str>)?;
    let shot_area = MenuItem::with_id(app, ID_SHOT_AREA, text.shot_area, true, None::<&str>)?;
    let shot_full = MenuItem::with_id(app, ID_SHOT_FULL, text.shot_full, true, None::<&str>)?;
    let shot_window = MenuItem::with_id(app, ID_SHOT_WINDOW, text.shot_window, true, None::<&str>)?;
    let screenshot = Submenu::with_items(
        app,
        text.screenshot,
        true,
        &[&shot_area, &shot_full, &shot_window],
    )?;
    let pause_text = if clipboard_enabled() {
        text.pause_clipboard
    } else {
        text.resume_clipboard
    };
    let pause = MenuItem::with_id(app, ID_PAUSE_CLIPBOARD, pause_text, true, None::<&str>)?;
    let dark = MenuItem::with_id(app, ID_DARK_MODE, text.dark_mode, true, None::<&str>)?;
    let settings = MenuItem::with_id(app, ID_SETTINGS, text.settings, true, None::<&str>)?;
    let update = MenuItem::with_id(app, ID_UPDATE, text.update, true, None::<&str>)?;
    let about = MenuItem::with_id(app, ID_ABOUT, text.about, true, None::<&str>)?;
    let restart = MenuItem::with_id(app, ID_RESTART, text.restart, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, ID_QUIT, text.quit, true, None::<&str>)?;
    let sep_top = PredefinedMenuItem::separator(app)?;
    let sep_mid = PredefinedMenuItem::separator(app)?;
    let sep_bottom = PredefinedMenuItem::separator(app)?;

    let menu = Menu::with_items(
        app,
        &[
            &show,
            &recent_menu,
            &clipboard,
            &screenshot,
            &sep_top,
            &pause,
            &dark,
            &sep_mid,
            &settings,
            &update,
            &about,
            &sep_bottom,
            &restart,
            &quit,
        ],
    )?;
    Ok(TrayMenu {
        menu,
        pause_item: pause,
        recent_menu,
    })
}

/// 信息面板动作 → 与经典菜单共用同一套处理（动作字符串由前端 TrayPanelView 发出）
fn handle_panel_action(app: &tauri::AppHandle, action: &str) {
    match action {
        "show" => handle_menu_event(app, ID_SHOW),
        "settings" => handle_menu_event(app, ID_SETTINGS),
        "update" => handle_menu_event(app, ID_UPDATE),
        "quit" => handle_menu_event(app, ID_QUIT),
        "pause-clipboard" => handle_menu_event(app, ID_PAUSE_CLIPBOARD),
        "dark-mode" => handle_menu_event(app, ID_DARK_MODE),
        other => {
            if let Some(plugin_id) = other.strip_prefix("plugin:") {
                handle_menu_event(app, &format!("{RECENT_PREFIX}{plugin_id}"));
            } else {
                log::warn!("未知的托盘面板动作: {other}");
            }
        }
    }
}

/// 初始化系统托盘（含截图、剪贴板、深色模式、重启、退出菜单）
pub(crate) fn setup_tray(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let text = labels();
    let paused = !clipboard_enabled();

    // 优先使用专用模板图；缺失时退回应用图标，两者都没有则返回错误由调用方降级为无托盘启动
    let icon = match load_tray_icon(paused) {
        Some(icon) => icon,
        None => app
            .default_window_icon()
            .cloned()
            .ok_or("缺少托盘图标与默认窗口图标，无法创建系统托盘")?,
    };

    let TrayMenu { menu, pause_item, recent_menu } = build_menu(app, text)?;

    // with_id 注册到 App 管理器；退出时必须 remove_tray_by_id，否则 macOS 上易残留幽灵图标
    let _tray = TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .icon_as_template(true)
        .tooltip(text.tooltip)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| handle_menu_event(app, event.id.as_ref()))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                rect,
                ..
            } = event
            {
                if tray_panel::panel_enabled() {
                    // 信息面板样式：锚定到图标矩形（物理像素）
                    let pos = rect.position.to_physical::<f64>(1.0);
                    let size = rect.size.to_physical::<f64>(1.0);
                    tray_panel::toggle_panel(
                        tray.app_handle(),
                        (pos.x, pos.y, size.width, size.height),
                    );
                } else {
                    toggle_window(tray.app_handle());
                }
            }
        })
        .build(app)?;

    watch_settings(app, pause_item, recent_menu);
    tray_panel::listen_panel_actions(app.handle(), handle_panel_action);
    Ok(())
}
