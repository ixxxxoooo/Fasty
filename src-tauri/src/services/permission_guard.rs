// @author ixxxxoooo
//! 插件权限守卫 — 在 Rust 命令侧强制校验 manifest permissions
//!
//! 约定：
//! - `plugin_id` 为 None / 空 / "system" 时视为系统调用（Launcher / Settings），放行
//! - 其余情况必须匹配插件声明的权限，否则返回 Err

use crate::services::plugin_manager::check_plugin_permission;

/// 校验调用方是否拥有指定权限
///
/// # 参数
/// - `plugin_id`: 调用方插件 ID；系统上下文传 None 或 "system"
/// - `permission`: 所需权限标识（如 shell.execute / network）
///
/// # 返回值
/// 通过返回 Ok(())，拒绝返回错误信息
pub fn require_permission(plugin_id: Option<&str>, permission: &str) -> Result<(), String> {
    let Some(id) = plugin_id.map(str::trim).filter(|s| !s.is_empty() && *s != "system") else {
        return Ok(());
    };

    if check_plugin_permission(id, permission) {
        Ok(())
    } else {
        Err(format!(
            "插件 \"{id}\" 未声明权限 \"{permission}\"，请在 plugin.json 的 permissions 中添加"
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_system_caller_allowed() {
        assert!(require_permission(None, "shell.execute").is_ok());
        assert!(require_permission(Some("system"), "network").is_ok());
        assert!(require_permission(Some(""), "fs.read").is_ok());
        assert!(require_permission(Some("  "), "fs.write").is_ok());
    }
}
