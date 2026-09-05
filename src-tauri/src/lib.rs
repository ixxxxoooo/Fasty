// @author ygw
//! Fasty 后端入口 — 模块导出与 Tauri 应用初始化

mod commands;
mod models;
mod services;
mod storage;

use commands::clipboard::{
    add_clipboard_entry, clear_clipboard_history, delete_clipboard_entry, get_clipboard_history,
    toggle_clipboard_pin,
};
use commands::search::search;
use commands::settings::{get_all_settings, get_setting, reset_setting, set_setting};
use commands::tools::{
    calculate, date_to_timestamp, format_json, get_current_timestamp, minify_json,
    timestamp_to_date,
};
use log::info;
use services::search_engine::get_search_engine;
use storage::database;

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

            // 初始化搜索引擎
            let _ = get_search_engine();

            info!("Fasty 后端初始化完成");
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
        ])
        .run(tauri::generate_context!())
        .expect("启动 Tauri 应用失败");
}
