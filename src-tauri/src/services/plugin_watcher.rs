// @author ixxxxoooo
//! 插件热插拔 — 文件系统 Watcher 实现
//!
//! 监听 `~/.fasty/plugins/` 目录变化，当插件文件（plugin.json、资源等）
//! 被创建、修改或删除时，增量 rescan 受影响的插件并通知前端刷新。

use crate::error::AppResult;
use crate::services::lock_util::LockRecover;
use crate::services::plugin_manager::{get_plugin_manager, PluginManager};
use crate::services::search_engine::get_search_engine;
use log::{error, info, warn};
use notify::{Event, EventKind, RecursiveMode, Watcher};
use std::collections::HashSet;
use std::sync::mpsc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// 防抖窗口（毫秒）— 同一插件目录在此时间内的多次变更合并为一次 rescan
const DEBOUNCE_MS: u64 = 500;

/// 启动插件目录文件 Watcher（后台线程）
///
/// # 参数
/// - `app_handle`: Tauri 应用句柄，用于 emit 事件到前端
pub fn start_plugin_watcher(app_handle: AppHandle) {
    let user_dir = PluginManager::user_plugins_dir();
    if !user_dir.exists() {
        if let Err(e) = std::fs::create_dir_all(&user_dir) {
            warn!("创建用户插件目录失败: {e}");
            return;
        }
    }

    let (tx, rx) = mpsc::channel::<notify::Result<Event>>();

    // 创建 watcher（macOS 使用 FSEvents，延迟 200ms 合并底层事件）
    let mut watcher = match notify::recommended_watcher(tx) {
        Ok(w) => w,
        Err(e) => {
            error!("创建文件 Watcher 失败: {e}");
            return;
        }
    };

    if let Err(e) = watcher.watch(&user_dir, RecursiveMode::Recursive) {
        error!("监听用户插件目录失败: {e}");
        return;
    }

    info!("插件目录 Watcher 已启动: {}", user_dir.display());

    // 后台线程处理文件变更事件
    std::thread::spawn(move || {
        // 防止 watcher 被 drop
        let _watcher = watcher;
        // 防抖：收集变更的插件 ID，定期批量处理
        let mut pending: HashSet<String> = HashSet::new();
        let mut last_event = Instant::now();

        loop {
            match rx.recv_timeout(Duration::from_millis(DEBOUNCE_MS)) {
                Ok(Ok(event)) => {
                    // 提取受影响的插件目录名（即插件 ID）
                    for path in &event.paths {
                        if let Some(plugin_id) = extract_plugin_id(path, &user_dir) {
                            match event.kind {
                                EventKind::Create(_)
                                | EventKind::Modify(_)
                                | EventKind::Remove(_) => {
                                    pending.insert(plugin_id);
                                    last_event = Instant::now();
                                }
                                _ => {}
                            }
                        }
                    }
                }
                Ok(Err(e)) => {
                    warn!("文件 Watcher 错误: {e}");
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    // 超时 → 检查是否有待处理的变更且已过防抖窗口
                    if !pending.is_empty()
                        && last_event.elapsed() >= Duration::from_millis(DEBOUNCE_MS)
                    {
                        let ids: Vec<String> = pending.drain().collect();
                        process_plugin_changes(&ids, &app_handle);
                    }
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    info!("插件 Watcher 通道关闭，退出监听");
                    break;
                }
            }
        }
    });
}

/// 从文件路径中提取插件 ID（用户目录下的第一级子目录名）
fn extract_plugin_id(path: &std::path::Path, user_dir: &std::path::Path) -> Option<String> {
    let relative = path.strip_prefix(user_dir).ok()?;
    let first_component = relative.components().next()?;
    let dir_name = first_component.as_os_str().to_str()?;
    Some(dir_name.to_string())
}

/// 处理一批插件变更：增量 rescan + 更新搜索索引 + 通知前端
fn process_plugin_changes(plugin_ids: &[String], app_handle: &AppHandle) {
    info!(
        "插件热更新: 检测到 {} 个插件变更: {:?}",
        plugin_ids.len(),
        plugin_ids
    );

    let user_dir = PluginManager::user_plugins_dir();

    for plugin_id in plugin_ids {
        let plugin_dir = user_dir.join(plugin_id);
        let plugin_json = plugin_dir.join("plugin.json");

        if plugin_json.exists() {
            // 插件存在 → rescan（新增或修改）
            match rescan_single_plugin(plugin_id) {
                Ok(_) => info!("插件热更新成功: {plugin_id}"),
                Err(e) => error!("插件热更新失败 {plugin_id}: {e}"),
            }
        } else if !plugin_dir.exists() {
            // 插件目录被删除 → 从搜索索引移除
            let engine = get_search_engine();
            let mut engine = engine.write().expect("搜索引擎锁被污染");
            engine.unregister_plugin(plugin_id);
            info!("插件已从搜索索引移除: {plugin_id}");
        }
    }

    // 通知前端刷新插件列表
    if let Err(e) = app_handle.emit("plugin-changed", plugin_ids) {
        warn!("通知前端插件变更失败: {e}");
    }
}

/// 增量 rescan 单个插件：重新读取 manifest → 更新数据库 → 更新搜索索引
fn rescan_single_plugin(plugin_id: &str) -> AppResult<()> {
    let user_dir = PluginManager::user_plugins_dir();
    let plugin_json = user_dir.join(plugin_id).join("plugin.json");

    let manifest = PluginManager::read_manifest(&plugin_json)
        .map_err(|e| format!("读取 plugin.json 失败: {e}"))?;

    // 更新插件管理器
    let pm = get_plugin_manager();
    let mut pm = pm.lock_or_recover();

    // 检查是否已存在
    if let Some(existing) = pm.plugins.iter_mut().find(|p| p.manifest.id == plugin_id) {
        // 更新 manifest
        existing.manifest = manifest.clone();
        info!("插件 manifest 已更新: {plugin_id}");
    } else {
        // 新插件 — 添加到列表
        pm.plugins.push(crate::models::PluginInfo {
            manifest: manifest.clone(),
            enabled: true,
            installed: true,
            builtin: false,
        });
        info!("新插件已注册: {plugin_id}");
    }

    drop(pm);

    // 更新搜索索引
    let engine = get_search_engine();
    let mut engine = engine.write().expect("搜索引擎锁被污染");
    engine.register_plugin(&manifest);

    Ok(())
}
