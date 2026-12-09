// @author ixxxxoooo
//! 系统托盘 — 托盘图标、菜单与点击行为

use super::window::{show_window, toggle_window};
use tauri::Emitter;

/// 托盘图标固定 ID（退出时按此 ID 移除，避免进程已死图标残留）
const TRAY_ID: &str = "fasty_tray";

/// 移除系统托盘图标（退出 / 重启前调用）
pub(crate) fn remove_tray(app: &tauri::AppHandle) {
    if let Some(tray) = app.remove_tray_by_id(TRAY_ID) {
        // 显式 drop，尽快从 macOS 状态栏摘掉
        drop(tray);
        log::info!("系统托盘已移除");
    }
}

/// 初始化系统托盘（含重启、退出菜单）
pub(crate) fn setup_tray(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    // 缺少默认图标时返回错误（不再 panic），由调用方降级为无托盘继续启动
    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or("缺少默认窗口图标，无法创建系统托盘")?;

    let show_item = MenuItem::with_id(app, "show", "显示 Fasty", true, None::<&str>)?;
    let settings_item = MenuItem::with_id(app, "settings", "设置...", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let restart_item = MenuItem::with_id(app, "restart", "重新启动", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出 Fasty", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &show_item,
            &settings_item,
            &separator,
            &restart_item,
            &quit_item,
        ],
    )?;

    // with_id 注册到 App 管理器；退出时必须 remove_tray_by_id，否则 macOS 上易残留幽灵图标
    let _tray = TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .icon_as_template(true)
        .tooltip("Fasty")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_window(app),
            "settings" => {
                show_window(app);
                let _ = app.emit_to("launcher", "navigate", "settings");
            }
            "restart" => {
                remove_tray(app);
                app.restart();
            }
            "quit" => {
                remove_tray(app);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}
