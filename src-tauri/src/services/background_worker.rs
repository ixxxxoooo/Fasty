// @author ixxxxoooo
//! 插件后台任务管理服务
//!
//! 允许插件注册后台定时任务，在应用生命周期内持续运行。
//! 后台任务通过 Tauri 事件系统与前端插件通信。

use crate::error::AppResult;
use crate::services::lock_util::LockRecover;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

/// 后台任务信息
struct BackgroundTask {
    /// 插件 ID
    plugin_id: String,
    /// 任务名称
    task_name: String,
    /// 执行间隔（毫秒），0 = 只执行一次
    interval_ms: u64,
    /// 关联的命令
    command: String,
    /// 是否正在运行
    running: bool,
    /// 停止信号（取消线程用）
    cancel_token: Option<std::sync::Arc<std::sync::atomic::AtomicBool>>,
}

/// 后台任务管理器
pub struct BackgroundWorkerManager {
    tasks: HashMap<String, BackgroundTask>,
    app_handle: Option<tauri::AppHandle>,
}

static WORKER_MANAGER: OnceLock<Mutex<BackgroundWorkerManager>> = OnceLock::new();

impl BackgroundWorkerManager {
    /// 创建空的后台任务管理器
    pub fn new() -> Self {
        Self {
            tasks: HashMap::new(),
            app_handle: None,
        }
    }

    /// 设置 Tauri AppHandle（初始化时调用）
    pub fn set_app_handle(&mut self, handle: tauri::AppHandle) {
        self.app_handle = Some(handle);
    }

    /// 注册后台任务
    ///
    /// # 参数
    /// - `plugin_id`: 插件 ID
    /// - `task_name`: 任务名称
    /// - `interval_ms`: 执行间隔（毫秒），0 表示只执行一次
    /// - `command`: 关联命令
    pub fn register_task(
        &mut self,
        plugin_id: &str,
        task_name: &str,
        interval_ms: u64,
        command: &str,
    ) -> AppResult<()> {
        let key = format!("{}:{}", plugin_id, task_name);
        if self.tasks.contains_key(&key) {
            return Err(format!("任务已存在: {key}").into());
        }

        let task = BackgroundTask {
            plugin_id: plugin_id.to_string(),
            task_name: task_name.to_string(),
            interval_ms,
            command: command.to_string(),
            running: false,
            cancel_token: None,
        };

        self.tasks.insert(key, task);
        log::info!("注册后台任务: {}:{}", plugin_id, task_name);
        Ok(())
    }

    /// 启动指定插件的所有后台任务
    pub fn start_plugin_tasks(&mut self, plugin_id: &str) {
        let handle = match &self.app_handle {
            Some(h) => h.clone(),
            None => return,
        };

        let keys: Vec<String> = self
            .tasks
            .keys()
            .filter(|k| k.starts_with(&format!("{}:", plugin_id)))
            .cloned()
            .collect();

        for key in keys {
            if let Some(task) = self.tasks.get_mut(&key) {
                if task.running {
                    continue;
                }

                let cancel = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                task.cancel_token = Some(cancel.clone());
                task.running = true;

                let handle = handle.clone();
                let pid = task.plugin_id.clone();
                let tname = task.task_name.clone();
                let cmd = task.command.clone();
                let interval = task.interval_ms;

                std::thread::spawn(move || {
                    use tauri::Emitter;
                    log::info!("后台任务已启动: {}:{}", pid, tname);

                    loop {
                        if cancel.load(std::sync::atomic::Ordering::Relaxed) {
                            log::info!("后台任务已停止: {}:{}", pid, tname);
                            break;
                        }

                        // 发送任务执行事件到前端
                        let _ = handle.emit(
                            "background-task-tick",
                            serde_json::json!({
                                "pluginId": pid,
                                "taskName": tname,
                                "command": cmd,
                            }),
                        );

                        if interval == 0 {
                            break; // 只执行一次
                        }

                        std::thread::sleep(Duration::from_millis(interval));
                    }
                });
            }
        }
    }

    /// 停止指定插件的所有后台任务
    pub fn stop_plugin_tasks(&mut self, plugin_id: &str) {
        for (key, task) in &mut self.tasks {
            if key.starts_with(&format!("{}:", plugin_id)) && task.running {
                if let Some(ref token) = task.cancel_token {
                    token.store(true, std::sync::atomic::Ordering::Relaxed);
                }
                task.running = false;
                log::info!("后台任务已停止: {}", key);
            }
        }
    }

    /// 移除指定插件的所有后台任务
    pub fn remove_plugin_tasks(&mut self, plugin_id: &str) {
        self.stop_plugin_tasks(plugin_id);
        self.tasks.retain(|k, _| !k.starts_with(&format!("{}:", plugin_id)));
    }

    /// 获取所有后台任务列表
    pub fn list_tasks(&self) -> Vec<crate::models::BackgroundTaskInfo> {
        self.tasks
            .values()
            .map(|t| crate::models::BackgroundTaskInfo {
                plugin_id: t.plugin_id.clone(),
                task_name: t.task_name.clone(),
                running: t.running,
            })
            .collect()
    }
}

impl Default for BackgroundWorkerManager {
    fn default() -> Self {
        Self::new()
    }
}

/// 获取全局后台任务管理器
pub fn get_worker_manager() -> &'static Mutex<BackgroundWorkerManager> {
    WORKER_MANAGER.get_or_init(|| Mutex::new(BackgroundWorkerManager::new()))
}

/// 初始化后台任务管理器
pub fn init_background_workers(handle: tauri::AppHandle) {
    let mgr = get_worker_manager();
    let mut mgr = mgr.lock_or_recover();
    mgr.set_app_handle(handle);

    // 从插件配置中加载 background 配置并启动
    let pm = crate::services::plugin_manager::get_plugin_manager();
    let pm = pm.lock_or_recover();
    for plugin in pm.get_plugin_list() {
        if !plugin.enabled || !plugin.installed {
            continue;
        }
        if let Some(ref bg) = plugin.manifest.background {
            for svc in &bg.services {
                let _ = mgr.register_task(
                    &plugin.manifest.id,
                    &svc.name,
                    svc.interval,
                    &svc.command,
                );
            }
            if bg.auto_start {
                mgr.start_plugin_tasks(&plugin.manifest.id);
            }
        }
    }
    log::info!("后台任务管理器初始化完成");
}
