// @author ixxxxoooo
//! 插件权限守卫 — 在 Rust 命令侧强制校验 manifest permissions
//!
//! 约定：
//! - `plugin_id` 为 None / 空 / "system" 时视为系统调用（Launcher / Settings），放行
//! - 其余情况必须匹配插件声明的权限，否则返回 Err

use crate::error::{AppError, AppResult};
use crate::services::plugin_manager::check_plugin_permission;

/// 校验调用方是否拥有指定权限
///
/// # 参数
/// - `plugin_id`: 调用方插件 ID；系统上下文传 None 或 "system"
/// - `permission`: 所需权限标识（如 shell.execute / network）
///
/// # 返回值
/// 通过返回 Ok(())，拒绝返回错误信息
pub fn require_permission(plugin_id: Option<&str>, permission: &str) -> AppResult<()> {
    let Some(id) = plugin_id
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "system")
    else {
        return Ok(());
    };

    if check_plugin_permission(id, permission) {
        Ok(())
    } else {
        Err(AppError::denied(format!(
            "插件 \"{id}\" 未声明权限 \"{permission}\"，请在 plugin.json 的 permissions 中添加"
        )))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::lock_util::LockRecover;
    use crate::services::plugin_manager::get_plugin_manager;
    use crate::storage::database::ensure_test_db;

    /// 初始化测试用插件管理器（加载真实 plugin.json）
    fn init_test_plugin_manager() {
        ensure_test_db();
        let pm = get_plugin_manager();
        let mut pm = pm.lock_or_recover();
        pm.init();
    }

    #[test]
    fn test_system_caller_allowed() {
        assert!(require_permission(None, "shell.execute").is_ok());
        assert!(require_permission(Some("system"), "network").is_ok());
        assert!(require_permission(Some(""), "fs.read").is_ok());
        assert!(require_permission(Some("  "), "fs.write").is_ok());
    }

    #[test]
    fn test_unknown_plugin_denied() {
        // 不存在的插件 ID 应被拒绝
        assert!(require_permission(Some("nonexistent-plugin-xyz"), "shell.execute").is_err());
    }

    #[test]
    fn test_whitespace_treated_as_system() {
        // 仅含空白字符的 plugin_id 视为系统调用，放行
        assert!(require_permission(Some("   "), "anything").is_ok());
        assert!(require_permission(Some("\t"), "anything").is_ok());
    }

    #[test]
    fn test_plugin_with_declared_permission_allowed() {
        init_test_plugin_manager();
        // process-manager 声明了 "shell"，应匹配 shell.execute
        assert!(require_permission(Some("process-manager"), "shell.execute").is_ok());
    }

    #[test]
    fn test_plugin_without_permission_denied() {
        init_test_plugin_manager();
        // json-formatter 未声明任何权限
        assert!(require_permission(Some("json-formatter"), "shell.execute").is_err());
    }

    #[test]
    fn test_plugin_exact_permission_match() {
        init_test_plugin_manager();
        // clipboard-history 声明了 clipboard.read
        assert!(require_permission(Some("clipboard-history"), "clipboard.read").is_ok());
        assert!(require_permission(Some("clipboard-history"), "network").is_err());
    }

    #[test]
    fn test_plugin_filesystem_permission_mapping() {
        init_test_plugin_manager();
        // batch-rename 声明 filesystem，应映射到 fs.read / fs.write
        assert!(require_permission(Some("batch-rename"), "fs.read").is_ok());
        assert!(require_permission(Some("batch-rename"), "fs.write").is_ok());
    }

    #[test]
    fn test_plugin_network_permission() {
        init_test_plugin_manager();
        // speed-test 声明 network
        assert!(require_permission(Some("speed-test"), "network").is_ok());
        assert!(require_permission(Some("speed-test"), "shell.execute").is_err());
    }
}
