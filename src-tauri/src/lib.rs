// @author ixxxxoooo
//! Fasty 后端入口 — 模块导出与 Tauri 应用组装
//!
//! - `app`：启动编排（bootstrap）、窗口管理（window）、系统托盘（tray）
//! - `commands`：Tauri command 薄层，注册表见 `commands::registry`
//! - `services`：业务服务层；`storage`：SQLite 持久化；`models`：数据模型

mod app;
mod commands;
mod error;
mod models;
mod services;
mod storage;

/// 启动 Tauri 应用
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    app::bootstrap::install_panic_hook();
    app::bootstrap::init_logger();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(app::bootstrap::setup)
        .invoke_handler(commands::registry::handler())
        .build(tauri::generate_context!())
        .expect("构建 Tauri 应用失败")
        .run(|app, event| {
            // macOS 上 Cmd+Q / Dock 退出有时不走 ExitRequested，统一在 Exit 里摘托盘
            if let tauri::RunEvent::Exit = event {
                app::tray::remove_tray(app);
            }
        });
}
