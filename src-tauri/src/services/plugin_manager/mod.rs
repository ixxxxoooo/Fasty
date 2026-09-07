// @author ygw
//! 插件管理服务 — 内置插件扫描、状态持久化与内容匹配

mod builtin_fallback;
mod lifecycle;
mod matcher;
mod permissions;
mod scan;

pub use permissions::{check_plugin_permission, init_plugin_manager, is_plugin_active};

use crate::models::PluginInfo;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};

/// 插件管理器实例
pub struct PluginManager {
    pub(crate) plugins: Vec<PluginInfo>,
}

static PLUGIN_MANAGER: OnceLock<Mutex<PluginManager>> = OnceLock::new();

/// 插件管理器是否已完成首次扫描与索引注册
static PLUGIN_MANAGER_READY: AtomicBool = AtomicBool::new(false);

impl PluginManager {
    /// 创建空的插件管理器
    pub fn new() -> Self {
        Self {
            plugins: Vec::new(),
        }
    }
}

impl Default for PluginManager {
    fn default() -> Self {
        Self::new()
    }
}

/// 获取全局插件管理器实例
pub fn get_plugin_manager() -> &'static Mutex<PluginManager> {
    PLUGIN_MANAGER.get_or_init(|| Mutex::new(PluginManager::new()))
}

/// 插件管理器是否已就绪（首次 init 完成）
pub fn is_plugin_manager_ready() -> bool {
    PLUGIN_MANAGER_READY.load(Ordering::Acquire)
}

/// 标记插件管理器已就绪
pub fn mark_plugin_manager_ready() {
    PLUGIN_MANAGER_READY.store(true, Ordering::Release);
}

/// 阻塞等待插件管理器就绪（最多 wait_ms 毫秒）
///
/// 用于 IPC 热路径：避免异步启动竞态导致前端拿到空插件列表并清空白屏。
pub fn wait_plugin_manager_ready(wait_ms: u64) {
    if is_plugin_manager_ready() {
        return;
    }
    let step = 20;
    let mut waited = 0u64;
    while waited < wait_ms {
        if is_plugin_manager_ready() {
            return;
        }
        std::thread::sleep(std::time::Duration::from_millis(step));
        waited += step;
    }
}
