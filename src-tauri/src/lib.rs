// @author ygw
//! Fasty 后端入口 — 模块导出与 Tauri 应用初始化
//! 包含系统托盘、窗口管理、插件扫描、命令注册

mod commands;
mod models;
mod services;
mod storage;

use commands::clipboard::{
    add_clipboard_entry, clear_clipboard_history, delete_clipboard_entry, get_clipboard_history,
    toggle_clipboard_pin,
};
use commands::plugin::{
    disable_plugin, enable_plugin, get_plugins, match_content, reinstall_plugin,
    uninstall_plugin,
};
use commands::search::search;
use commands::settings::{get_all_settings, get_setting, reset_setting, set_setting};
use commands::tools::{
    calculate, date_to_timestamp, format_json, get_current_timestamp, minify_json,
    timestamp_to_date,
};
use log::info;
use services::plugin_manager::init_plugin_manager;
use storage::database;
use tauri::{Emitter, Manager};

/// 切换窗口显示/隐藏
fn toggle_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("launcher") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

/// 显示窗口
fn show_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("launcher") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// 初始化系统托盘
fn setup_tray(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let show_item = MenuItem::with_id(app, "show", "显示 Fasty", true, None::<&str>)?;
    let settings_item = MenuItem::with_id(app, "settings", "设置...", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出 Fasty", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &settings_item, &quit_item])?;

    let _tray = TrayIconBuilder::with_id("fasty_tray")
        .icon(app.default_window_icon().unwrap().clone())
        .icon_as_template(true)
        .tooltip("Fasty")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_window(app),
            "settings" => {
                show_window(app);
                // 前端通过事件导航到设置页
                if let Some(window) = app.get_webview_window("launcher") {
                    let _ = window.emit("navigate", "settings");
                }
            }
            "quit" => {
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

/// 隐藏窗口的 Tauri 命令（前端 ESC 调用）
#[tauri::command]
fn hide_window(window: tauri::WebviewWindow) {
    let _ = window.hide();
}

/// 启动 Tauri 应用
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // 初始化数据库
            database::init_database(app.handle()).map_err(|e| {
                log::error!("数据库初始化失败: {e}");
                Box::new(e) as Box<dyn std::error::Error>
            })?;

            // 初始化插件管理器并注册搜索索引
            init_plugin_manager();

            // 初始化系统托盘
            setup_tray(app)?;

            // 显示窗口（避免白屏闪烁，visible 初始为 false）
            if let Some(window) = app.get_webview_window("launcher") {
                // 窗口关闭请求时隐藏而非退出
                let window_clone = window.clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = window_clone.hide();
                    }
                });

                // 延迟显示窗口，确保前端渲染完成
                let window_show = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(200));
                    let _ = window_show.show();
                    let _ = window_show.set_focus();
                });
            }

            info!("Fasty 后端初始化完成（含托盘）");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            search,
            get_setting,
            set_setting,
            get_all_settings,
            reset_setting,
            get_clipboard_history,
            add_clipboard_entry,
            delete_clipboard_entry,
            clear_clipboard_history,
            toggle_clipboard_pin,
            format_json,
            minify_json,
            timestamp_to_date,
            date_to_timestamp,
            get_current_timestamp,
            calculate,
            hide_window,
            get_plugins,
            enable_plugin,
            disable_plugin,
            uninstall_plugin,
            reinstall_plugin,
            match_content,
        ])
        .run(tauri::generate_context!())
        .expect("启动 Tauri 应用失败");
}
