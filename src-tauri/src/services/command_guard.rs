// @author ixxxxoooo
//! 外部命令执行校验 — 为 exec / spawn / stream 命令提供统一的参数合法性检查
//!
//! 约定：
//! - 所有调用方：命令非空、长度受限、参数数量与长度受限、不含 NUL 字符
//! - 插件调用方：命令只能是「裸命令名」（交给 PATH 解析）或「绝对路径」，
//!   禁止 `./x`、`../x`、`dir/x` 这类依赖工作目录的相对路径

use crate::error::AppResult;

/// 命令字符串最大长度
const MAX_CMD_LEN: usize = 4096;
/// 参数最大个数
const MAX_ARG_COUNT: usize = 256;
/// 单个参数最大长度（字节）
const MAX_ARG_LEN: usize = 64 * 1024;

/// 判断调用方是否为宿主
fn is_host_caller(plugin_id: Option<&str>) -> bool {
    plugin_id
        .map(str::trim)
        .is_none_or(|id| id.is_empty() || id == "system")
}

/// 校验待执行的命令与参数
///
/// # 参数
/// - `plugin_id`: 调用方插件 ID；宿主传 None 或 "system"
/// - `cmd`: 命令
/// - `args`: 参数列表
///
/// # 返回值
/// 合法返回 Ok(())，否则返回错误信息
pub fn validate_command(plugin_id: Option<&str>, cmd: &str, args: &[String]) -> AppResult<()> {
    let cmd = cmd.trim();
    if cmd.is_empty() {
        return Err("命令不能为空".into());
    }
    if cmd.len() > MAX_CMD_LEN {
        return Err("命令过长".into());
    }
    if cmd.contains('\0') {
        return Err("命令包含非法字符".into());
    }
    if args.len() > MAX_ARG_COUNT {
        return Err(format!("参数个数超过上限 {MAX_ARG_COUNT}").into());
    }
    if args
        .iter()
        .any(|a| a.len() > MAX_ARG_LEN || a.contains('\0'))
    {
        return Err("参数过长或包含非法字符".into());
    }
    if !is_host_caller(plugin_id) && cmd.contains('/') && !cmd.starts_with('/') {
        return Err("插件只能使用命令名或绝对路径，不允许相对路径".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn test_valid_commands() {
        assert!(validate_command(Some("p"), "cat", &args(&["/etc/hosts"])).is_ok());
        assert!(validate_command(Some("p"), "/usr/bin/osascript", &args(&["-e", "x"])).is_ok());
        assert!(validate_command(None, "./local.sh", &[]).is_ok());
    }

    #[test]
    fn test_empty_and_nul_rejected() {
        assert!(validate_command(None, "  ", &[]).is_err());
        assert!(validate_command(None, "ls\0", &[]).is_err());
        assert!(validate_command(None, "ls", &args(&["a\0b"])).is_err());
    }

    #[test]
    fn test_plugin_relative_path_rejected() {
        assert!(validate_command(Some("p"), "./evil", &[]).is_err());
        assert!(validate_command(Some("p"), "../evil", &[]).is_err());
        assert!(validate_command(Some("p"), "bin/evil", &[]).is_err());
    }

    #[test]
    fn test_limits() {
        let many = vec!["x".to_string(); MAX_ARG_COUNT + 1];
        assert!(validate_command(None, "ls", &many).is_err());
        let long = vec!["x".repeat(MAX_ARG_LEN + 1)];
        assert!(validate_command(None, "ls", &long).is_err());
    }
}
