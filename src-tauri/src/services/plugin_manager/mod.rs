// @author ygw
//! 插件管理服务 — 内置插件扫描、状态持久化与内容匹配

mod builtin_fallback;
mod lifecycle;
mod matcher;
mod permissions;
mod scan;

pub use permissions::{check_plugin_permission, init_plugin_manager, is_plugin_active};

use crate::models::PluginInfo;
use std::sync::{Mutex, OnceLock};

/// 插件管理器实例
pub struct PluginManager {
    pub(crate) plugins: Vec<PluginInfo>,
}

static PLUGIN_MANAGER: OnceLock<Mutex<PluginManager>> = OnceLock::new();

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
