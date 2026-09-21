// @author ixxxxoooo
//! Fasty 后端入口 — 模块导出与 Tauri 应用初始化
//! 包含系统托盘、窗口管理（失焦隐藏 + 跟随鼠标所在显示器）、插件扫描

mod commands;
mod models;
mod services;
mod storage;

use commands::app::{get_app_icon, list_apps, open_app, refresh_apps};
use commands::clipboard::{
    add_clipboard_entry, clear_clipboard_history, clipboard_read_image,
    delete_clipboard_entry, get_clipboard_favorites,
    get_clipboard_history, is_clipboard_monitoring, search_clipboard, set_clipboard_monitor,
    toggle_clipboard_favorite, toggle_clipboard_pin, write_image_file_to_clipboard,
    write_to_clipboard,
};
use commands::db::{db_clear, db_get, db_list, db_put, db_remove};
use commands::force_keyboard::{apply_force_keyboard, list_keyboard_sources};
use commands::fs::{file_exists, file_metadata, fs_copy, fs_delete, fs_mkdir, fs_rename, fs_write_binary, read_dir, read_file, write_file};
use commands::http::{exec_command, http_request, spawn_process};
use commands::input::{paste_file, paste_text, type_string};
use commands::plugin::{
    check_plugin_permission, disable_plugin, enable_plugin, execute_main_hide_command,
    get_active_window_info, get_default_plugin_items, get_plugin_base_path, get_plugins,
    get_plugins_lite,
    get_recent_usage, get_selected_text,
    install_third_party_plugin, list_background_tasks, match_active_window, match_content, match_content_all,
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
    check_accessibility_permission, get_accessibility_status, get_finder_selection, get_launcher_shortcut, get_plugin_shortcuts,
    get_super_panel_middle_click_enabled, get_super_panel_mouse_enabled, get_super_panel_mouse_threshold,
    get_super_panel_shortcut, is_shortcuts_suspended, open_accessibility_settings, paste_and_replace_text,
    register_plugin_global_shortcut, request_accessibility_permission, set_launcher_shortcut,
    set_plugin_shortcut, set_shortcuts_suspended, set_super_panel_middle_click_enabled,
    set_super_panel_mouse_enabled, set_super_panel_mouse_threshold, set_super_panel_shortcut,
    simulate_paste, smart_preview_detect, trigger_super_panel, unregister_plugin_global_shortcut,
};
use commands::system::{
    get_app_version, get_battery_info, get_disk_info, get_file_icon, get_path, get_platform,
    read_current_browser_url, read_current_folder_path, shell_beep, shell_open_in_terminal,
    shell_open_path, shell_open_url, shell_show_in_folder, shell_trash_item, show_notification,
    show_notification_with_id,
};
use commands::tools::{
    base64_decode, base64_encode, calculate, compute_hash, convert_all, convert_units,
    date_to_timestamp, dict_lookup, dict_search, format_json, get_current_timestamp, minify_json,
    timestamp_to_date, translate_text, unit_catalog,
};
use commands::window::{
    get_window_type, is_dark_mode, notify_launcher_ui_ready, set_expend_height, set_window_always_on_top, set_window_size,
    show_main_window, show_open_dialog, show_save_dialog, start_drag,
};
use log::info;
use services::plugin_manager::init_plugin_manager;
use services::shortcut_service;
use storage::database;
use tauri::{Emitter, Manager};

// ───────────────────────────── 窗口管理 ──────────────────────────────

/// 隐藏 launcher 并通知前端（用于自动清空搜索框等）
fn hide_launcher_window(window: &tauri::WebviewWindow) {
    save_window_geometry(window);
    let _ = window.hide();
    services::force_keyboard::restore_on_launcher_hide();
    let _ = window.emit("fasty:window-hidden", ());
}

/// 切换 launcher 窗口显示/隐藏
pub(crate) fn toggle_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("launcher") {
        if window.is_visible().unwrap_or(false) {
            hide_launcher_window(&window);
        } else {
            show_window(app);
        }
    }
}

/// 显示 launcher 窗口（跟随鼠标所在显示器；同屏可保留上次位置）
///
/// 与 open_plugin 路径一致：异步等待前端首帧就绪后再显示，
/// 消除冷启动「先白屏后内容」的闪烁（WebView 首帧合成完成前不 show）。
pub(crate) fn show_window(app: &tauri::AppHandle) {
    if app.get_webview_window("launcher").is_some() {
        let app_clone = app.clone();
        std::thread::spawn(move || {
            // 前端 notify_launcher_ui_ready 就绪信号；最多等 80ms 兜底避免卡死
            shortcut_service::wait_for_launcher_ui_ready(80);
            if let Some(w) = app_clone.get_webview_window("launcher") {
                restore_and_show(&w);
            }
        });
    }
}

/// 判断物理坐标点是否落在显示器矩形内（半开区间 [x, x+w) × [y, y+h)）
pub(crate) fn point_in_monitor(px: i32, py: i32, mon_x: i32, mon_y: i32, mon_w: u32, mon_h: u32) -> bool {
    px >= mon_x
        && py >= mon_y
        && px < mon_x.saturating_add(mon_w as i32)
        && py < mon_y.saturating_add(mon_h as i32)
}

/// 计算 launcher 在目标显示器上的物理像素位置
///
/// - 保存位置已在目标显示器上 → 沿用（保留用户拖动习惯）
/// - 否则 → 在该显示器居中
fn calc_launcher_position(
    mon_x: i32,
    mon_y: i32,
    mon_w: u32,
    mon_h: u32,
    win_w: u32,
    win_h: u32,
    saved: Option<(i32, i32)>,
) -> (i32, i32) {
    if let Some((sx, sy)) = saved {
        if point_in_monitor(sx, sy, mon_x, mon_y, mon_w, mon_h) {
            return (sx, sy);
        }
    }
    let x = mon_x + (mon_w as i32 - win_w as i32) / 2;
    let y = mon_y + (mon_h as i32 - win_h as i32) / 2;
    (x, y)
}

/// 将窗口放到鼠标当前所在的显示器上
///
/// 多屏下唤醒时跟随光标所在屏；同屏则尽量恢复上次拖动位置。
fn position_on_cursor_monitor(window: &tauri::WebviewWindow) {
    use services::settings_service::get_setting;

    let saved = match (
        get_setting("window_x").and_then(|v| v.parse::<i32>().ok()),
        get_setting("window_y").and_then(|v| v.parse::<i32>().ok()),
    ) {
        (Some(x), Some(y)) => Some((x, y)),
        _ => None,
    };

    let win_size = window.outer_size().unwrap_or(tauri::PhysicalSize {
        width: 780,
        height: 560,
    });

    let monitors = match window.available_monitors() {
        Ok(list) if !list.is_empty() => list,
        _ => {
            // 拿不到显示器列表时回退：有保存位置则用，否则系统居中
            if let Some((x, y)) = saved {
                let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
                    x,
                    y,
                }));
            } else {
                let _ = window.center();
            }
            return;
        }
    };

    // 优先用光标所在屏；失败则主屏 / 第一块屏
    let target = window
        .cursor_position()
        .ok()
        .and_then(|cursor| {
            monitors.iter().find(|m| {
                let p = m.position();
                let s = m.size();
                point_in_monitor(
                    cursor.x.round() as i32,
                    cursor.y.round() as i32,
                    p.x,
                    p.y,
                    s.width,
                    s.height,
                )
            })
        })
        .or_else(|| {
            window
                .primary_monitor()
                .ok()
                .flatten()
                .and_then(|primary| {
                    let name = primary.name();
                    monitors
                        .iter()
                        .find(|m| m.name() == name)
                        .or(monitors.first())
                })
        })
        .or(monitors.first());

    let Some(monitor) = target else {
        let _ = window.center();
        return;
    };

    let mon_pos = monitor.position();
    let mon_size = monitor.size();
    let (x, y) = calc_launcher_position(
        mon_pos.x,
        mon_pos.y,
        mon_size.width,
        mon_size.height,
        win_size.width,
        win_size.height,
        saved,
    );

    let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition { x, y }));
}

/// 恢复窗口并显示（跟随鼠标所在显示器；同屏保留上次位置）
fn restore_and_show(window: &tauri::WebviewWindow) {
    // 仅在高度偏离标准值时才 resize，避免每次唤醒强制 set_size 造成闪白
    let scale = window.scale_factor().unwrap_or(1.0);
    let cur = window.outer_size().unwrap_or(tauri::PhysicalSize {
        width: 780,
        height: 560,
    });
    let logical_w = ((cur.width as f64) / scale).max(580.0);
    let logical_h = (cur.height as f64) / scale;
    let target_h: f64 = 560.0;

    if (logical_h - target_h).abs() > 2.0 {
        let _ = window.set_size(tauri::Size::Logical(tauri::LogicalSize {
            width: logical_w,
            height: target_h,
        }));
    }

    position_on_cursor_monitor(window);

    let _ = window.show();
    let _ = window.set_focus();
    // 必须在 show/focus 之后切换：WKWebView 获焦前切输入法会被文档输入源盖回
    services::force_keyboard::apply_on_launcher_show();
    let _ = window.emit("fasty:window-shown", ());
}

/// 窗口 geometry 防抖保存：收集位置/尺寸后异步写入数据库
/// 仅针对 launcher 主窗口保存，防止分离插件或截图等独立窗口覆盖主窗口几何数据
fn save_window_geometry(window: &tauri::WebviewWindow) {
    if window.label() != "launcher" {
        return;
    }

    let pos = window.outer_position().ok();
    let size = window.outer_size().ok();

    // 异步写入，不阻塞当前线程
    std::thread::spawn(move || {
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
    });
}

// ───────────────────────────── 系统托盘 ──────────────────────────────

/// 托盘图标固定 ID（退出时按此 ID 移除，避免进程已死图标残留）
const TRAY_ID: &str = "fasty_tray";

/// 移除系统托盘图标（退出 / 重启前调用）
/// 构建时间戳（秒）→ 本地时间文本；用于启动日志里确认运行的是哪个构建。
fn build_stamp_text() -> String {
    let seconds: i64 = env!("FASTY_BUILD_STAMP").parse().unwrap_or(0);
    if seconds <= 0 {
        return "unknown".to_string();
    }
    chrono::DateTime::from_timestamp(seconds, 0)
        .map(|utc| {
            utc.with_timezone(&chrono::Local)
                .format("%Y-%m-%d %H:%M:%S")
                .to_string()
        })
        .unwrap_or_else(|| "unknown".to_string())
}

fn remove_tray(app: &tauri::AppHandle) {
    if let Some(tray) = app.remove_tray_by_id(TRAY_ID) {
        // 显式 drop，尽快从 macOS 状态栏摘掉
        drop(tray);
        log::info!("系统托盘已移除");
    }
}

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

    // with_id 注册到 App 管理器；退出时必须 remove_tray_by_id，否则 macOS 上易残留幽灵图标
    let _tray = TrayIconBuilder::with_id(TRAY_ID)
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

// ───────────────────────────── Tauri 命令 ──────────────────────────────

/// 隐藏当前窗口（前端 ESC 调用），同时保存窗口位置/尺寸
#[tauri::command]
fn hide_window(window: tauri::WebviewWindow) {
    if window.label() == "launcher" {
        hide_launcher_window(&window);
        return;
    }
    let _ = window.hide();
}

// ───────────────────────────── 启动入口 ──────────────────────────────

/// 启动 Tauri 应用
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // 全局 panic hook：确保任何线程 panic 都会写入日志
    std::panic::set_hook(Box::new(|info| {
        let thread = std::thread::current();
        let thread_name = thread.name().unwrap_or("<unnamed>");
        let payload = if let Some(s) = info.payload().downcast_ref::<&str>() {
            s.to_string()
        } else if let Some(s) = info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "Box<dyn Any>".to_string()
        };
        let location = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "<unknown>".into());

        // 同时写到 stderr 和 log（如果 logger 已初始化）
        let msg = format!(
            "PANIC in thread '{}' at {}: {}",
            thread_name, location, payload
        );
        eprintln!("{}", msg);
        log::error!("{}", msg);

        // 打印 backtrace
        let bt = std::backtrace::Backtrace::force_capture();
        eprintln!("Backtrace:\n{}", bt);
        log::error!("Backtrace:\n{}", bt);
    }));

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
            // macOS 通知库默认会查找 "use_default" 应用并弹出选应用对话框；启动时绑定真实 Bundle ID
            #[cfg(target_os = "macos")]
            {
                if let Err(e) = notify_rust::set_application(&crate::services::accessibility::current_bundle_id()) {
                    log::warn!("设置通知 Bundle ID 失败（可忽略若已设置）: {e}");
                }
            }

            // 初始化数据库
            database::init_database(app.handle()).map_err(|e| {
                log::error!("数据库初始化失败: {e}");
                Box::new(e) as Box<dyn std::error::Error>
            })?;

            // 后台初始化：插件管理器 / Worker / 网页快开索引 / 全局快捷键 / 自启动插件
            // 全部异步执行，launcher 窗口先展示（利用 bootCache 缓存默认列表）
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                // 插件管理器初始化（含磁盘扫描 + DB upsert + 搜索索引注册）
                // 放在 spawn_blocking 中避免阻塞 tokio 异步线程
                let app_handle_inner = app_handle.clone();
                let _ = tokio::task::spawn_blocking(move || {
                    init_plugin_manager();
                    // 通知前端插件索引已就绪，可以刷新默认列表
                    let _ = app_handle_inner.emit("plugin-index-ready", ());
                }).await;

                services::background_worker::init_background_workers(app_handle.clone());
                services::reminder_service::init_reminder_service(app_handle.clone());
                services::web_quick::sync_search_index();
                // 按用户禁用列表过滤系统控制命令索引
                services::system_control_index::sync_search_index();
                shortcut_service::init_global_shortcuts(&app_handle);

                // 扫描用户标记为「跟随主程序同时启动运行」的插件，启动其后台任务
                let auto_start_ids = services::settings_service::get_auto_start_plugin_ids();
                if !auto_start_ids.is_empty() {
                    info!("自启动插件: {:?}", auto_start_ids);
                    let mgr = services::background_worker::get_worker_manager();
                    let mut mgr = mgr.lock().expect("后台任务管理器锁被污染");
                    for plugin_id in &auto_start_ids {
                        mgr.start_plugin_tasks(plugin_id);
                    }
                    // 通知前端有插件需要自启动（前端可按需自动进入插件页面）
                    let _ = app_handle.emit("plugins-auto-start", &auto_start_ids);
                }
            });

            // 初始化应用扫描器（后台线程，避免阻塞启动）
            std::thread::spawn(|| {
                services::app_scanner::init_app_scanner();
            });

            // 启动插件热插拔 Watcher（监听 ~/.fasty/plugins/ 目录变化）
            services::plugin_watcher::start_plugin_watcher(app.handle().clone());

            // 后台执行真实 Vision 预热，避免首次识别加载模型
            commands::media::warmup_ocr_engine();
            std::thread::spawn(commands::image_assets::cleanup_old_assets);

            // 预热超级面板独立窗口（后台静默就绪，彻底解决首次呼出白屏与唤醒延迟）
            shortcut_service::prewarm_super_panel_window(app.handle());

            // 启动剪贴板后台监听（由设置控制）
            services::clipboard_service::set_app_handle(app.handle().clone());
            if services::settings_service::get_setting("clipboard_enabled")
                .map(|v| v == "true")
                .unwrap_or(true)
            {
                services::clipboard_service::start_monitor();
            }

            // 启动全局鼠标监听（超级面板长按右键或中键触发，由设置控制）
            let mouse_enabled = services::settings_service::get_setting("super_panel_mouse_enabled")
                .map(|v| v == "true")
                .unwrap_or(false);
            let middle_click_enabled = services::settings_service::get_setting("super_panel_middle_click_enabled")
                .map(|v| v == "true")
                .unwrap_or(true);
            if mouse_enabled || middle_click_enabled {
                services::mouse_listener::start_mouse_listener(app.handle().clone());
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
                            hide_launcher_window(&w);
                        }
                        // 失焦 → 自动隐藏（Spotlight/Raycast 风格）
                        // 强制切输入法可能短暂丢焦，短窗口内忽略，避免立刻藏窗并恢复原输入法
                        tauri::WindowEvent::Focused(false) => {
                            if services::force_keyboard::should_suppress_focus_hide() {
                                return;
                            }
                            hide_launcher_window(&w);
                        }
                        // 获焦 → 再强制一次键盘（覆盖「按文档恢复输入法」）
                        tauri::WindowEvent::Focused(true) => {
                            services::force_keyboard::apply_on_launcher_show();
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

                // 等待前端首帧就绪后再显示窗口，彻底消除冷启动白屏
            // 冷启动（尤其 dev 模式 Vite 编译）耗时远超 100ms，
            // 必须等前端 notify_launcher_ui_ready 信号，而非固定延迟
            let window_show = window.clone();
            std::thread::spawn(move || {
                // 冷启动超时 8s（dev 模式 Vite 首次编译可能 3~5s）；
                // 生产构建通常 <500ms，超时仅为兜底防卡死
                shortcut_service::wait_for_launcher_ui_ready(8000);
                restore_and_show(&window_show);
            });
            }

            info!(
                "Fasty 后端初始化完成（构建时间 {}，进程 {}）",
                build_stamp_text(),
                std::process::id()
            );
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // ═══ 搜索 (2) ═══
            search,
            search_files,
            // ═══ 应用管理 (3) ═══
            open_app,
            get_app_icon,
            refresh_apps,
            list_apps,
            // ═══ 设置 (5) ═══
            get_setting,
            set_setting,
            get_all_settings,
            reset_setting,
            list_keyboard_sources,
            apply_force_keyboard,
            // ═══ 剪贴板 (13) ═══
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
            // ═══ 工具 (8) ═══
            format_json,
            minify_json,
            timestamp_to_date,
            date_to_timestamp,
            get_current_timestamp,
            calculate,
            convert_units,
            convert_all,
            unit_catalog,
            base64_encode,
            base64_decode,
            // ═══ 窗口管理 (10) ═══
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
            notify_launcher_ui_ready,
            // ═══ 快捷键 (7) ═══
            get_launcher_shortcut,
            set_launcher_shortcut,
            get_plugin_shortcuts,
            set_plugin_shortcut,
            set_shortcuts_suspended,
            is_shortcuts_suspended,
            get_super_panel_shortcut,
            set_super_panel_shortcut,
            get_super_panel_mouse_enabled,
            set_super_panel_mouse_enabled,
            get_super_panel_mouse_threshold,
            set_super_panel_mouse_threshold,
            get_super_panel_middle_click_enabled,
            set_super_panel_middle_click_enabled,
            paste_and_replace_text,
            simulate_paste,
            get_finder_selection,
            trigger_super_panel,
            check_accessibility_permission,
            get_accessibility_status,
            request_accessibility_permission,
            open_accessibility_settings,
            smart_preview_detect,
            // ═══ 插件管理 (20) ═══
            get_plugins,
            get_plugins_lite,
            get_default_plugin_items,
            get_recent_usage,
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
            list_background_tasks,
            // ═══ 通用定时提醒 (3) ═══
            commands::reminder::reminder_schedule,
            commands::reminder::reminder_cancel,
            commands::reminder::reminder_list,
            // ═══ 网页快开 (3) ═══
            commands::web_quick::list_web_quick_features,
            commands::web_quick::sync_web_quick_features,
            commands::web_quick::web_quick_run,
            // ═══ 系统控制 (2) ═══
            commands::system_control::sync_system_control_features,
            commands::system_control::open_automation_settings,
            // ═══ Shell / 系统 (13) ═══
            shell_open_path,
            shell_open_in_terminal,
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
            // ═══ 输入模拟 (3) ═══
            paste_text,
            paste_file,
            type_string,
            // ═══ 插件数据库 (5) ═══
            db_put,
            db_get,
            db_remove,
            db_list,
            db_clear,
            // ═══ 屏幕 (5) ═══
            get_primary_display,
            get_all_displays,
            get_cursor_position,
            screen_capture,
            screen_color_pick,
            // ═══ 测速 (2) ═══
            speed_test_download,
            speed_test_upload,
            // ═══ 文件系统 (10) ═══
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
            // ═══ HTTP / 进程 (3) ═══
            http_request,
            exec_command,
            spawn_process,
            // ═══ Hash / 翻译 / 词典 (4) ═══
            compute_hash,
            translate_text,
            dict_lookup,
            dict_search,
            // ═══ 系统监控 (9) ═══
            commands::sysmon::get_system_info,
            commands::sysmon::get_processes,
            commands::plugin_perf::get_plugin_perf_snapshot,
            commands::plugin_perf::list_app_windows,
            commands::plugin_perf::close_app_window,
            commands::sysmon::kill_process,
            commands::sysmon::query_port,
            commands::sysmon::scan_ports,
            commands::sysmon::get_listening_ports,
            commands::sysmon::get_local_ips,
            commands::sysmon::query_public_ip,
            commands::sysmon::query_ip,
            commands::image_pin::open_image_pin,
            commands::image_pin::close_image_pin,
            commands::image_assets::store_image_asset,
            commands::image_assets::copy_image_file,
            commands::image_assets::save_image_file,
            // ═══ 截图 (11) ═══
            commands::screenshot::capture_area,
            commands::screenshot::capture_fullscreen,
            commands::screenshot::capture_window,
            commands::screenshot::get_image_dimensions,
            commands::screenshot::read_image_as_base64,
            commands::screenshot::save_base64_image,
            commands::screenshot::copy_image_to_clipboard,
            commands::screenshot::get_screenshot_history,
            commands::screenshot::prune_screenshot_history,
            commands::screenshot::delete_screenshot,
            commands::screenshot::annotate_screenshot_image,
            // ═══ 系统增强 (3) ═══
            show_notification_with_id,
            get_disk_info,
            get_battery_info,
            // ═══ 快捷键增强 (2) ═══
            register_plugin_global_shortcut,
            unregister_plugin_global_shortcut,
            // ═══ TTS / OCR (4) ═══
            commands::media::tts_speak,
            commands::media::tts_stop,
            commands::media::tts_get_voices,
            commands::media::ocr_recognize,
            // ═══ 流式通信 / 下载 (11) ═══
            commands::stream::websocket_connect,
            commands::stream::websocket_send,
            commands::stream::websocket_close,
            commands::stream::sse_connect,
            commands::stream::sse_close,
            commands::stream::stream_command,
            commands::stream::stream_command_kill,
            commands::stream::download_file,
            commands::stream::download_pause,
            commands::stream::download_resume,
            commands::stream::download_cancel,
            // ═══ 图片处理 (10) ═══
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
            // ═══ 内置浏览器 (Fasty Browser) ═══
            commands::browser::browser_open,
            commands::browser::browser_navigate,
            commands::browser::browser_close,
            commands::browser::browser_set_size,
            commands::browser::browser_eval,
            commands::browser::browser_show,
            commands::browser::browser_hide,
            commands::browser::browser_list,
            commands::browser::browser_set_always_on_top,
            // ═══ AI (6) ═══
            commands::ai::ai_chat,
            commands::ai::ai_chat_stream,
            commands::ai::ai_get_models,
            commands::ai::ai_get_config,
            commands::ai::ai_abort,
            commands::ai::ai_image_generate,
        ])
        .build(tauri::generate_context!())
        .expect("构建 Tauri 应用失败")
        .run(|app, event| {
            // macOS 上 Cmd+Q / Dock 退出有时不走 ExitRequested，统一在 Exit 里摘托盘
            if let tauri::RunEvent::Exit = event {
                remove_tray(app);
                // 退出前清掉截图浮层与静帧会话，避免留下悬空的置顶窗口与内存
                commands::screenshot_overlay::shutdown_overlays(app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{calc_launcher_position, point_in_monitor};

    #[test]
    fn test_point_in_monitor_bounds() {
        // 主屏 1920x1080 @ (0,0)
        assert!(point_in_monitor(0, 0, 0, 0, 1920, 1080));
        assert!(point_in_monitor(1919, 1079, 0, 0, 1920, 1080));
        assert!(!point_in_monitor(1920, 0, 0, 0, 1920, 1080));
        assert!(!point_in_monitor(-1, 100, 0, 0, 1920, 1080));
        // 副屏在右侧
        assert!(point_in_monitor(2000, 100, 1920, 0, 1920, 1080));
        assert!(!point_in_monitor(100, 100, 1920, 0, 1920, 1080));
    }

    #[test]
    fn test_calc_launcher_position_same_monitor_keeps_saved() {
        let (x, y) = calc_launcher_position(0, 0, 1920, 1080, 780, 560, Some((100, 200)));
        assert_eq!((x, y), (100, 200));
    }

    #[test]
    fn test_calc_launcher_position_other_monitor_centers() {
        // 保存位置在主屏，目标是副屏 → 副屏居中
        let (x, y) = calc_launcher_position(1920, 0, 1920, 1080, 780, 560, Some((100, 200)));
        assert_eq!(x, 1920 + (1920 - 780) / 2);
        assert_eq!(y, 0 + (1080 - 560) / 2);
    }

    #[test]
    fn test_calc_launcher_position_no_saved_centers() {
        let (x, y) = calc_launcher_position(0, 0, 1920, 1080, 780, 560, None);
        assert_eq!((x, y), ((1920 - 780) / 2, (1080 - 560) / 2));
    }
}
