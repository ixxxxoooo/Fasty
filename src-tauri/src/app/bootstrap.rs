// @author ixxxxoooo
//! 应用启动编排 — panic 钩子、日志、数据库、后台服务与 launcher 窗口行为
//!
//! `setup` 拆成若干语义化步骤，每一步职责单一，失败策略明确：
//! 数据库初始化失败会中止启动；托盘等非关键组件失败只记录告警。

use std::error::Error;

use log::info;
use tauri::{Emitter, Manager};

use super::tray::setup_tray;
use super::window::{hide_launcher_window, restore_and_show};
use crate::services;
use crate::services::lock_util::LockRecover;
use crate::services::plugin_manager::init_plugin_manager;
use crate::services::shortcut_service;
use crate::storage::database;

/// 冷启动等待前端首帧就绪的最长时间（dev 模式 Vite 首次编译可能 3~5s，生产构建通常 <500ms）
const COLD_START_UI_READY_TIMEOUT_MS: u64 = 8000;

/// 安装全局 panic 钩子：任何线程 panic 都会写入日志并输出 backtrace
pub fn install_panic_hook() {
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
        let msg = format!("PANIC in thread '{thread_name}' at {location}: {payload}");
        eprintln!("{msg}");
        log::error!("{msg}");

        let bt = std::backtrace::Backtrace::force_capture();
        eprintln!("Backtrace:\n{bt}");
        log::error!("Backtrace:\n{bt}");
    }));
}

/// 初始化 env_logger（带毫秒时间戳与模块位置）
pub fn init_logger() {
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
}

/// Tauri `setup` 入口
pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn Error>> {
    bind_notification_identity();

    database::init_database(app.handle()).map_err(|e| {
        log::error!("数据库初始化失败: {e}");
        Box::new(e) as Box<dyn Error>
    })?;

    spawn_async_services(app.handle().clone());
    services::update_service::start_background(app.handle().clone());
    start_native_services(app);

    // 托盘属于非关键组件：失败只告警，不阻断启动
    if let Err(e) = setup_tray(app) {
        log::warn!("系统托盘初始化失败，将以无托盘模式运行: {e}");
    }

    configure_launcher_window(app);

    info!("Fasty 后端初始化完成");
    Ok(())
}

/// macOS 通知库默认会查找 "use_default" 应用并弹出选应用对话框；启动时绑定真实 Bundle ID
fn bind_notification_identity() {
    #[cfg(target_os = "macos")]
    {
        if let Err(e) = notify_rust::set_application(&services::accessibility::current_bundle_id())
        {
            log::warn!("设置通知 Bundle ID 失败（可忽略若已设置）: {e}");
        }
    }
}

/// 后台异步初始化：插件管理器 / Worker / 网页快开索引 / 全局快捷键 / 自启动插件
///
/// 全部异步执行，launcher 窗口先展示（利用 bootCache 缓存默认列表）
fn spawn_async_services(app_handle: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        // 插件管理器初始化（含磁盘扫描 + DB upsert + 搜索索引注册），放在 spawn_blocking 避免阻塞异步线程
        let handle_for_index = app_handle.clone();
        let _ = tokio::task::spawn_blocking(move || {
            init_plugin_manager();
            // 通知前端插件索引已就绪，可以刷新默认列表
            let _ = handle_for_index.emit("plugin-index-ready", ());
        })
        .await;

        services::background_worker::init_background_workers(app_handle.clone());
        services::reminder_service::init_reminder_service(app_handle.clone());
        services::web_quick::sync_search_index();
        // 按用户禁用列表过滤系统控制命令索引
        services::system_control_index::sync_search_index();
        shortcut_service::init_global_shortcuts(&app_handle);

        start_auto_start_plugins(&app_handle);
    });
}

/// 启动用户标记为「跟随主程序同时启动运行」的插件后台任务
fn start_auto_start_plugins(app_handle: &tauri::AppHandle) {
    let auto_start_ids = services::settings_service::get_auto_start_plugin_ids();
    if auto_start_ids.is_empty() {
        return;
    }
    info!("自启动插件: {auto_start_ids:?}");
    {
        let mgr = services::background_worker::get_worker_manager();
        let mut mgr = mgr.lock_or_recover();
        for plugin_id in &auto_start_ids {
            mgr.start_plugin_tasks(plugin_id);
        }
    }
    // 通知前端有插件需要自启动（前端可按需自动进入插件页面）
    let _ = app_handle.emit("plugins-auto-start", &auto_start_ids);
}

/// 启动原生后台服务：应用扫描、插件 Watcher、OCR 预热、剪贴板与鼠标监听
fn start_native_services(app: &tauri::App) {
    // 应用扫描器放到后台线程，避免阻塞启动
    std::thread::spawn(services::app_scanner::init_app_scanner);

    // 监听 ~/.fasty/plugins/ 目录变化（插件热插拔）
    services::plugin_watcher::start_plugin_watcher(app.handle().clone());

    // 后台执行真实 Vision 预热，避免首次识别加载模型
    crate::commands::media::warmup_ocr_engine();
    std::thread::spawn(crate::commands::image_assets::cleanup_old_assets);

    // 预热超级面板独立窗口（后台静默就绪，解决首次呼出白屏与唤醒延迟）
    shortcut_service::prewarm_super_panel_window(app.handle());

    start_clipboard_monitor(app);
    start_mouse_listener(app);
}

/// 读取布尔型设置，不存在时使用默认值
fn bool_setting(key: &str, default: bool) -> bool {
    services::settings_service::get_setting(key)
        .map(|v| v == "true")
        .unwrap_or(default)
}

/// 启动剪贴板后台监听（由设置控制）
fn start_clipboard_monitor(app: &tauri::App) {
    services::clipboard_service::set_app_handle(app.handle().clone());
    if bool_setting("clipboard_enabled", true) {
        services::clipboard_service::start_monitor();
    }
}

/// 启动全局鼠标监听（超级面板长按右键或中键触发，由设置控制）
fn start_mouse_listener(app: &tauri::App) {
    let mouse_enabled = bool_setting("super_panel_mouse_enabled", false);
    let middle_click_enabled = bool_setting("super_panel_middle_click_enabled", true);
    if mouse_enabled || middle_click_enabled {
        services::mouse_listener::start_mouse_listener(app.handle().clone());
    }
}

/// 配置 launcher 窗口行为：关闭隐藏、失焦隐藏、主题联动与冷启动首帧显示
fn configure_launcher_window(app: &tauri::App) {
    let Some(window) = app.get_webview_window("launcher") else {
        return;
    };
    register_launcher_events(&window, app.handle().clone());

    // 等待前端 notify_launcher_ui_ready 信号再显示窗口，彻底消除冷启动白屏；
    // 超时仅为兜底防卡死
    let window_show = window.clone();
    std::thread::spawn(move || {
        shortcut_service::wait_for_launcher_ui_ready(COLD_START_UI_READY_TIMEOUT_MS);
        restore_and_show(&window_show);
    });
}

/// 注册 launcher 窗口事件：关闭 → 隐藏；失焦 → 隐藏；获焦 → 强制键盘；主题 → 广播
fn register_launcher_events(window: &tauri::WebviewWindow, app_handle: tauri::AppHandle) {
    let w = window.clone();
    window.on_window_event(move |event| match event {
        // 关闭请求 → 隐藏（不退出进程）
        tauri::WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            hide_launcher_window(&w);
        }
        // 失焦 → 自动隐藏（Spotlight/Raycast 风格）；强制切输入法可能短暂丢焦，短窗口内忽略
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
                _ => "light",
            };
            let _ = app_handle.emit("theme-changed", theme_str);
        }
        _ => {}
    });
}
