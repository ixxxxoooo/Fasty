// @author ygw
//! 插件权限检查与全局初始化

use super::get_plugin_manager;
use crate::models::PluginManifest;
use crate::services::lock_util::LockRecover;
use crate::services::search_engine::{get_search_engine, register_settings_item};

/// 判断插件当前是否启用且已安装（用于全局快捷键触发时决定是否跳转）
///
/// # 参数
/// - `id`: 插件 ID
///
/// # 返回值
/// 启用且已安装返回 true
pub fn is_plugin_active(id: &str) -> bool {
    let pm = get_plugin_manager();
    let pm = pm.lock_or_recover();
    pm.get_plugin_list()
        .iter()
        .any(|p| p.manifest.id == id && p.enabled && p.installed)
}

/// 检查插件是否拥有指定权限
///
/// 支持精确匹配和前缀匹配：
/// - 精确匹配: "clipboard.read" 匹配 "clipboard.read"
/// - 前缀匹配: "shell" 匹配 "shell.execute"
/// - 通配符: "filesystem" 匹配 "fs.read" 和 "fs.write"
///
/// # 参数
/// - `plugin_id`: 插件 ID
/// - `permission`: 所需权限标识
///
/// # 返回值
/// true 表示插件拥有该权限
pub fn check_plugin_permission(plugin_id: &str, permission: &str) -> bool {
    let pm = get_plugin_manager();
    let pm = pm.lock_or_recover();
    let plugin = match pm.plugins.iter().find(|p| p.manifest.id == plugin_id) {
        Some(p) => p,
        None => return false,
    };

    let required = permission.to_lowercase();
    for perm in &plugin.manifest.permissions {
        let declared = perm.to_lowercase();
        // 精确匹配
        if declared == required {
            return true;
        }
        // 前缀匹配: "shell" 匹配 "shell.execute"
        if required.starts_with(&declared) && required[declared.len()..].starts_with('.') {
            return true;
        }
        // 反向前缀: "shell.execute" 声明了 → "shell" 需求满足
        if declared.starts_with(&required) && declared[required.len()..].starts_with('.') {
            return true;
        }
        // 特殊映射: "filesystem" 等价于 "fs.read" + "fs.write"
        if declared == "filesystem" && (required.starts_with("fs.") || required == "filesystem") {
            return true;
        }
    }
    false
}

/// 初始化插件管理器并注册搜索引擎索引
pub fn init_plugin_manager() {
    log::info!("开始初始化插件管理器并注册搜索索引");
    let pm = get_plugin_manager();
    let mut pm = pm.lock_or_recover();
    pm.init();

    // 注册设置项到搜索引擎
    register_settings_item();

    // 注册所有已启用且已安装的插件
    let enabled_plugins: Vec<PluginManifest> = pm
        .get_plugin_list()
        .into_iter()
        .filter(|p| p.enabled && p.installed)
        .map(|p| p.manifest)
        .collect();

    drop(pm);

    let engine = get_search_engine();
    let mut engine = engine.write().expect("搜索引擎锁被污染");
    // 使用批量注册，启动时仅重建一次前缀索引（而非 N 个插件重建 N 次）
    engine.register_plugins_batch(&enabled_plugins);
    drop(engine);

    // 标记就绪：此后 get_plugins / get_default_plugin_items 可安全返回完整列表
    super::mark_plugin_manager_ready();
    log::info!("插件搜索索引注册完成");
}
