// @author ixxxxoooo
//! Fasty 后端入口 — 模块导出与 Tauri 应用初始化
//! 包含系统托盘、窗口管理（失焦隐藏 + 位置持久化）、插件扫描

mod commands;
mod models;
mod services;
mod storage;

use commands::app::{get_app_icon, open_app, refresh_apps};
use commands::clipboard::{
    add_clipboard_entry, clear_clipboard_history, clipboard_read_image,
    delete_clipboard_entry, get_clipboard_favorites,
    get_clipboard_history, is_clipboard_monitoring, search_clipboard, set_clipboard_monitor,
    toggle_clipboard_favorite, toggle_clipboard_pin, write_image_file_to_clipboard,
    write_to_clipboard,
};
use commands::db::{db_clear, db_get, db_list, db_put, db_remove};
use commands::fs::{file_exists, file_metadata, fs_copy, fs_delete, fs_mkdir, fs_rename, fs_write_binary, read_dir, read_file, write_file};
use commands::http::{exec_command, http_request, spawn_process};
use commands::input::{paste_file, paste_text, type_string};
use commands::plugin::{
    check_plugin_permission, disable_plugin, enable_plugin, execute_main_hide_command,
    get_active_window_info, get_plugin_base_path, get_plugins, get_selected_text,
    install_third_party_plugin, match_active_window, match_content, match_content_all,
    match_files, match_image, pick_plugin_directory, register_background_task, reinstall_plugin,
    start_background_tasks, stop_background_tasks, uninstall_plugin,
};
use commands::screen::{
    get_all_displays, get_cursor_position, get_primary_display, screen_capture, screen_color_pick,
};
use commands::speedtest::{speed_test_download, speed_test_upload};
use commands::search::{search, search_files};
use commands::settings::{get_all_settings, get_setting, reset_setting, set_setting};
use commands::shortcuts::{
    get_launcher_shortcut, get_plugin_shortcuts, get_super_panel_shortcut,
    register_plugin_global_shortcut, set_launcher_shortcut,
    set_plugin_shortcut, set_shortcuts_suspended, set_super_panel_shortcut,
    unregister_plugin_global_shortcut,
};
use commands::system::{
    get_app_version, get_battery_info, get_disk_info, get_file_icon, get_path, get_platform,
    read_current_browser_url, read_current_folder_path, shell_beep, shell_open_path,
    shell_open_url, shell_show_in_folder, shell_trash_item, show_notification,
    show_notification_with_id,
};
use commands::tools::{
    base64_decode, base64_encode, calculate, compute_hash, date_to_timestamp, format_json,
    get_current_timestamp, minify_json, timestamp_to_date, translate_text,
};
use commands::window::{
    get_window_type, is_dark_mode, set_expend_height, set_window_always_on_top, set_window_size,
    show_main_window, show_open_dialog, show_save_dialog, start_drag,
};
use log::info;
use services::plugin_manager::init_plugin_manager;
use services::shortcut_service;
use storage::database;
use tauri::{Emitter, Manager};

// ───────────────────────────── 窗口管理 ──────────────────────────────

/// 切换 launcher 窗口显示/隐藏
pub(crate) fn toggle_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("launcher") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            restore_and_show(&window);
        }
    }
}

/// 显示 launcher 窗口（恢复上次保存的位置与尺寸）
pub(crate) fn show_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("launcher") {
        restore_and_show(&window);
    }
}

/// 恢复窗口并显示（恢复上次保存的位置，首次启动时居中）
fn restore_and_show(window: &tauri::WebviewWindow) {
    use services::settings_service::get_setting;

    // 固定高度，宽度保留当前值（用户可能调过宽度）
    let scale = window.scale_factor().unwrap_or(1.0);
    let cur = window.outer_size().unwrap_or(tauri::PhysicalSize { width: 780, height: 560 });
    let logical_w = ((cur.width as f64) / scale).max(580.0);
    let logical_h: f64 = 560.0;

    let _ = window.set_size(tauri::Size::Logical(tauri::LogicalSize {
        width: logical_w,
        height: logical_h,
    }));

    // 尝试从数据库恢复上次保存的位置
    let saved_x = get_setting("window_x").and_then(|v| v.parse::<i32>().ok());
    let saved_y = get_setting("window_y").and_then(|v| v.parse::<i32>().ok());

    if let (Some(x), Some(y)) = (saved_x, saved_y) {
        // 恢复到上次保存的位置（物理像素坐标）
        let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
            x,
            y,
        }));
    } else {
        // 首次启动，没有保存过位置 → 居中
        let _ = window.center();
    }

    let _ = window.show();
    let _ = window.set_focus();
}

/// 保存窗口当前位置与尺寸到数据库（单事务批量写入）
fn save_window_geometry(window: &tauri::WebviewWindow) {
    let pos = window.outer_position().ok();
    let size = window.outer_size().ok();
    let sql = "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?1, ?2, CURRENT_TIMESTAMP)";

    let mut ops: Vec<(String, String)> = Vec::with_capacity(4);
    if let Some(p) = pos {
        ops.push(("window_x".into(), p.x.to_string()));
        ops.push(("window_y".into(), p.y.to_string()));
    }
    if let Some(s) = size {
        ops.push(("window_width".into(), s.width.to_string()));
        ops.push(("window_height".into(), s.height.to_string()));
    }

    if !ops.is_empty() {
        // 构建批量操作引用
        let batch: Vec<(&str, Vec<&dyn rusqlite::ToSql>)> = ops
            .iter()
            .map(|(k, v)| (sql, vec![k as &dyn rusqlite::ToSql, v as &dyn rusqlite::ToSql]))
            .collect();
        let batch_refs: Vec<(&str, &[&dyn rusqlite::ToSql])> = batch
            .iter()
            .map(|(s, p)| (*s, p.as_slice()))
            .collect();
        let _ = database::execute_batch_ops(&batch_refs);
    }
}

// ───────────────────────────── 系统托盘 ──────────────────────────────

/// 初始化系统托盘（含重启、退出菜单）
fn setup_tray(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let show_item = MenuItem::with_id(app, "show", "显示 Fasty", true, None::<&str>)?;
    let settings_item = MenuItem::with_id(app, "settings", "设置...", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let restart_item = MenuItem::with_id(app, "restart", "重新启动", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出 Fasty", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[&show_item, &settings_item, &separator, &restart_item, &quit_item],
    )?;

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
                let _ = app.emit_to("launcher", "navigate", "settings");
            }
            "restart" => {
                app.restart();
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

// ───────────────────────────── Tauri 命令 ──────────────────────────────

/// 隐藏当前窗口（前端 ESC 调用），同时保存窗口位置/尺寸
#[tauri::command]
fn hide_window(window: tauri::WebviewWindow) {
    save_window_geometry(&window);
    let _ = window.hide();
}

// ───────────────────────────── 启动入口 ──────────────────────────────

/// 启动 Tauri 应用
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info"))
        .format(|buf, record| {
            use std::io::Write;
            writeln!(
                buf,
                "[{} {} {}:{}] {}",
                chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f"),
                record.level(),
                record.module_path().unwrap_or(""),
                record.line().unwrap_or(0),
                record.args()
            )
        })
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            // 初始化数据库
            database::init_database(app.handle()).map_err(|e| {
                log::error!("数据库初始化失败: {e}");
                Box::new(e) as Box<dyn std::error::Error>
            })?;

            // 初始化插件管理器并注册搜索索引
            init_plugin_manager();

            // 初始化后台任务管理器
            services::background_worker::init_background_workers(app.handle().clone());

            // 同步网页快开条目到搜索索引
            services::web_quick::sync_search_index();

            // 初始化全局快捷键（唤起 Launcher + 自定义插件快捷键）
            shortcut_service::init_global_shortcuts(app.handle());

            // 初始化应用扫描器（后台线程，避免阻塞启动）
            std::thread::spawn(|| {
                services::app_scanner::init_app_scanner();
            });

            // 预热 OCR 工具（后台预编译 Swift 二进制，避免首次点击时等待编译）
            commands::media::warmup_ocr_binary();

            // 启动剪贴板后台监听（由设置控制）
            services::clipboard_service::set_app_handle(app.handle().clone());
            if services::settings_service::get_setting("clipboard_enabled")
                .map(|v| v == "true")
                .unwrap_or(true)
            {
                services::clipboard_service::start_monitor();
            }

            // 初始化系统托盘
            setup_tray(app)?;

            // 配置 launcher 窗口行为
            if let Some(window) = app.get_webview_window("launcher") {
                let w = window.clone();
                let app_handle_for_events = app.handle().clone();
                window.on_window_event(move |event| {
                    match event {
                        // 关闭请求 → 隐藏（不退出进程）
                        tauri::WindowEvent::CloseRequested { api, .. } => {
                            api.prevent_close();
                            save_window_geometry(&w);
                            let _ = w.hide();
                        }
                        // 失焦 → 自动隐藏（Spotlight/Raycast 风格）
                        tauri::WindowEvent::Focused(false) => {
                            save_window_geometry(&w);
                            let _ = w.hide();
                        }
                        // 主题变化 → 通知所有前端
                        tauri::WindowEvent::ThemeChanged(theme) => {
                            let theme_str = match theme {
                                tauri::Theme::Dark => "dark",
                                tauri::Theme::Light => "light",
                                _ => "light",
                            };
                            let _ = app_handle_for_events.emit("theme-changed", theme_str);
                        }
                        _ => {}
                    }
                });

                // 延迟显示避免白屏闪烁（使用 restore_and_show 保证居中）
                let window_show = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(100));
                    restore_and_show(&window_show);
                });
            }

            info!("Fasty 后端初始化完成");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // 搜索
            search,
            search_files,
            // 应用
            open_app,
            get_app_icon,
            refresh_apps,
            // 设置
            get_setting,
            set_setting,
            get_all_settings,
            reset_setting,
            // 剪贴板
            get_clipboard_history,
            get_clipboard_favorites,
            search_clipboard,
            add_clipboard_entry,
            delete_clipboard_entry,
            clear_clipboard_history,
            toggle_clipboard_pin,
            toggle_clipboard_favorite,
            write_to_clipboard,
            write_image_file_to_clipboard,
            set_clipboard_monitor,
            is_clipboard_monitoring,
            clipboard_read_image,
            // 工具
            format_json,
            minify_json,
            timestamp_to_date,
            date_to_timestamp,
            get_current_timestamp,
            calculate,
            base64_encode,
            base64_decode,
            // 窗口管理
            hide_window,
            show_main_window,
            set_window_size,
            set_window_always_on_top,
            get_window_type,
            show_open_dialog,
            show_save_dialog,
            is_dark_mode,
            start_drag,
            set_expend_height,
            // 快捷键
            get_launcher_shortcut,
            set_launcher_shortcut,
            get_plugin_shortcuts,
            set_plugin_shortcut,
            set_shortcuts_suspended,
            get_super_panel_shortcut,
            set_super_panel_shortcut,
            // 插件管理
            get_plugins,
            enable_plugin,
            disable_plugin,
            uninstall_plugin,
            reinstall_plugin,
            match_content,
            install_third_party_plugin,
            pick_plugin_directory,
            execute_main_hide_command,
            check_plugin_permission,
            get_plugin_base_path,
            match_content_all,
            match_files,
            match_image,
            match_active_window,
            get_active_window_info,
            get_selected_text,
            register_background_task,
            start_background_tasks,
            stop_background_tasks,
            // 网页快开
            commands::web_quick::list_web_quick_features,
            commands::web_quick::sync_web_quick_features,
            commands::web_quick::web_quick_run,
            // Shell / 系统 API
            shell_open_path,
            shell_show_in_folder,
            shell_open_url,
            shell_trash_item,
            shell_beep,
            show_notification,
            get_path,
            get_file_icon,
            get_platform,
            get_app_version,
            read_current_folder_path,
            read_current_browser_url,
            // 输入模拟
            paste_text,
            paste_file,
            type_string,
            // 插件数据库
            db_put,
            db_get,
            db_remove,
            db_list,
            db_clear,
            // 屏幕 API
            get_primary_display,
            get_all_displays,
            get_cursor_position,
            screen_capture,
            screen_color_pick,
            // 测速
            speed_test_download,
            speed_test_upload,
            // 文件系统 API
            read_file,
            write_file,
            read_dir,
            file_exists,
            file_metadata,
            fs_rename,
            fs_copy,
            fs_delete,
            fs_mkdir,
            fs_write_binary,
            // HTTP / 进程
            http_request,
            exec_command,
            spawn_process,
            // Hash / 翻译
            compute_hash,
            translate_text,
            // 系统监控
            commands::sysmon::get_system_info,
            commands::sysmon::get_processes,
            commands::sysmon::kill_process,
            commands::sysmon::query_port,
            commands::sysmon::scan_ports,
            commands::sysmon::get_listening_ports,
            commands::sysmon::get_local_ips,
            commands::sysmon::query_public_ip,
            commands::sysmon::query_ip,
            // 截图工具
            commands::screenshot::capture_area,
            commands::screenshot::capture_fullscreen,
            commands::screenshot::capture_window,
            commands::screenshot::get_image_dimensions,
            commands::screenshot::read_image_as_base64,
            commands::screenshot::save_base64_image,
            commands::screenshot::copy_image_to_clipboard,
            commands::screenshot::get_screenshot_history,
            commands::screenshot::delete_screenshot,
            commands::screenshot::open_screenshot_editor,
            // Shell / 系统 API（增强）
            show_notification_with_id,
            get_disk_info,
            get_battery_info,
            // 快捷键（增强）
            register_plugin_global_shortcut,
            unregister_plugin_global_shortcut,
            // TTS / OCR
            commands::media::tts_speak,
            commands::media::tts_stop,
            commands::media::tts_get_voices,
            commands::media::ocr_recognize,
            // 流式通信
            commands::stream::websocket_connect,
            commands::stream::websocket_send,
            commands::stream::websocket_close,
            commands::stream::sse_connect,
            commands::stream::sse_close,
            commands::stream::stream_command,
            commands::stream::stream_command_kill,
            // 下载管理
            commands::stream::download_file,
            commands::stream::download_pause,
            commands::stream::download_resume,
            commands::stream::download_cancel,
            // 图片处理
            commands::image_proc::image_get_info,
            commands::image_proc::image_resize,
            commands::image_proc::image_crop,
            commands::image_proc::image_rotate,
            commands::image_proc::image_flip,
            commands::image_proc::image_convert,
            commands::image_proc::image_watermark,
            commands::image_proc::image_adjust,
            commands::image_proc::image_blur,
            commands::image_proc::image_grayscale,
            // 内置浏览器
            commands::ubrowser::ubrowser_open,
            commands::ubrowser::ubrowser_navigate,
            commands::ubrowser::ubrowser_close,
            commands::ubrowser::ubrowser_set_size,
            commands::ubrowser::ubrowser_eval,
            commands::ubrowser::ubrowser_show,
            commands::ubrowser::ubrowser_hide,
            commands::ubrowser::ubrowser_list,
            commands::ubrowser::ubrowser_set_always_on_top,
        ])
        .run(tauri::generate_context!())
        .expect("启动 Tauri 应用失败");
}
