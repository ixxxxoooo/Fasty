// @author ixxxxoooo
//! 文件路径沙箱 — 约束插件对敏感目录的读写
//!
//! 约定：
//! - 宿主调用（plugin_id 为 None / 空 / "system"）不受限
//! - 插件调用：路径必须为非空、不含 NUL；先做词法归一化（折叠 `..`），再对最近的已存在祖先目录
//!   做 `canonicalize`（解析符号链接），最后与敏感目录规则比对
//! - 读取与写入使用不同的拒绝规则：写入额外禁止系统目录与 Shell 启动脚本等持久化入口

use crate::error::AppResult;
use std::path::{Component, Path, PathBuf};

/// 文件访问类型
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AccessKind {
    Read,
    Write,
}

/// 读写均禁止的 Home 相对目录（凭据、密钥、浏览器与系统隐私数据）
const DENY_HOME_DIRS: &[&str] = &[
    ".ssh",
    ".gnupg",
    ".aws",
    ".kube",
    ".docker",
    ".config/gcloud",
    "Library/Keychains",
    "Library/Application Support/com.apple.TCC",
    "Library/Cookies",
    "Library/Safari",
    "Library/Mail",
    "Library/Messages",
];

/// 仅禁止写入的 Home 相对路径（Shell 启动脚本、登录项等持久化入口）
const DENY_HOME_WRITE: &[&str] = &[
    ".zshrc",
    ".zshenv",
    ".zprofile",
    ".zlogin",
    ".bashrc",
    ".bash_profile",
    ".profile",
    "Library/LaunchAgents",
];

/// 读写均禁止的绝对路径前缀
const DENY_ABS_DIRS: &[&str] = &[
    "/etc",
    "/private/etc",
    "/Library/Keychains",
    "/private/var/db",
];

/// 仅禁止写入的绝对路径前缀（系统目录）
const DENY_ABS_WRITE: &[&str] = &[
    "/System",
    "/usr",
    "/bin",
    "/sbin",
    "/Library/LaunchAgents",
    "/Library/LaunchDaemons",
];

/// Fasty 自身应用数据目录名前缀（内含 fasty.db，存放设置与 API Key）
const APP_DATA_DIR_PREFIX: &str = "com.ixxxxoooo.fasty";

/// 判断调用方是否为宿主（宿主不受路径沙箱约束）
fn is_host_caller(plugin_id: Option<&str>) -> bool {
    plugin_id
        .map(str::trim)
        .is_none_or(|id| id.is_empty() || id == "system")
}

/// 词法归一化：折叠 `.` 与 `..`，不访问文件系统
fn normalize_lexically(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// 解析符号链接：对最近的已存在祖先做 canonicalize，再拼回尚不存在的尾部
fn resolve_existing_prefix(path: &Path) -> PathBuf {
    let mut tail: Vec<std::ffi::OsString> = Vec::new();
    let mut cursor = path.to_path_buf();
    loop {
        if let Ok(real) = cursor.canonicalize() {
            return tail.iter().rev().fold(real, |acc, part| acc.join(part));
        }
        match (
            cursor.file_name().map(|n| n.to_os_string()),
            cursor.parent(),
        ) {
            (Some(name), Some(parent)) => {
                tail.push(name);
                cursor = parent.to_path_buf();
            }
            _ => return path.to_path_buf(),
        }
    }
}

/// 规则判定：路径是否命中敏感目录
fn is_denied(resolved: &Path, home: Option<&Path>, kind: AccessKind) -> bool {
    let under = |prefix: &Path| resolved == prefix || resolved.starts_with(prefix);

    if DENY_ABS_DIRS.iter().any(|p| under(Path::new(p))) {
        return true;
    }
    if resolved.components().any(|c| {
        c.as_os_str()
            .to_str()
            .is_some_and(|s| s.starts_with(APP_DATA_DIR_PREFIX))
    }) {
        return true;
    }
    if let Some(home) = home {
        if DENY_HOME_DIRS.iter().any(|p| under(&home.join(p))) {
            return true;
        }
    }
    if kind == AccessKind::Write {
        if DENY_ABS_WRITE.iter().any(|p| under(Path::new(p))) {
            return true;
        }
        if let Some(home) = home {
            if DENY_HOME_WRITE.iter().any(|p| under(&home.join(p))) {
                return true;
            }
        }
    }
    false
}

/// 校验插件对路径的访问，通过时返回归一化后的路径
///
/// # 参数
/// - `plugin_id`: 调用方插件 ID；宿主传 None 或 "system"
/// - `path`: 目标路径
/// - `kind`: 读取或写入
///
/// # 返回值
/// 通过返回原始路径对应的 `PathBuf`（宿主调用原样返回，不做改写）；拒绝返回错误信息
pub fn guard_path(plugin_id: Option<&str>, path: &str, kind: AccessKind) -> AppResult<PathBuf> {
    if path.trim().is_empty() {
        return Err("路径不能为空".into());
    }
    if path.contains('\0') {
        return Err("路径包含非法字符".into());
    }
    let raw = PathBuf::from(path);
    if is_host_caller(plugin_id) {
        return Ok(raw);
    }
    if !raw.is_absolute() {
        return Err(format!("插件只能使用绝对路径: {path}").into());
    }
    let resolved = resolve_existing_prefix(&normalize_lexically(&raw));
    // macOS 上 /etc 等是指向 /private/etc 的符号链接，canonicalize 后 DENY_ABS_DIRS 同时覆盖两种形式
    if is_denied(&resolved, dirs::home_dir().as_deref(), kind) {
        log::warn!("路径沙箱拒绝: plugin={plugin_id:?}, path={path}, kind={kind:?}");
        return Err(format!("权限拒绝：插件不能访问受保护路径 \"{path}\"").into());
    }
    Ok(raw)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn home() -> PathBuf {
        PathBuf::from("/Users/tester")
    }

    #[test]
    fn test_host_caller_unrestricted() {
        assert!(guard_path(None, "/etc/hosts", AccessKind::Write).is_ok());
        assert!(guard_path(Some("system"), "relative/path", AccessKind::Read).is_ok());
    }

    #[test]
    fn test_empty_and_nul_rejected() {
        assert!(guard_path(None, "  ", AccessKind::Read).is_err());
        assert!(guard_path(Some("p"), "/tmp/a\0b", AccessKind::Read).is_err());
    }

    #[test]
    fn test_plugin_relative_path_rejected() {
        assert!(guard_path(Some("p"), "../secret", AccessKind::Read).is_err());
    }

    #[test]
    fn test_normalize_collapses_parent_dir() {
        assert_eq!(
            normalize_lexically(Path::new("/a/b/../c/./d")),
            PathBuf::from("/a/c/d")
        );
    }

    #[test]
    fn test_plugin_denied_system_dirs() {
        assert!(guard_path(Some("p"), "/etc/passwd", AccessKind::Read).is_err());
        assert!(guard_path(Some("p"), "/tmp/../etc/passwd", AccessKind::Read).is_err());
    }

    #[test]
    fn test_deny_rules_for_home() {
        let h = home();
        assert!(is_denied(
            &h.join(".ssh/id_rsa"),
            Some(&h),
            AccessKind::Read
        ));
        assert!(is_denied(
            &h.join("Library/Keychains/login.keychain-db"),
            Some(&h),
            AccessKind::Read
        ));
        assert!(!is_denied(
            &h.join("Documents/a.txt"),
            Some(&h),
            AccessKind::Read
        ));
        // 仅禁写
        assert!(!is_denied(&h.join(".zshrc"), Some(&h), AccessKind::Read));
        assert!(is_denied(&h.join(".zshrc"), Some(&h), AccessKind::Write));
        assert!(is_denied(
            &h.join("Library/LaunchAgents/x.plist"),
            Some(&h),
            AccessKind::Write
        ));
    }

    #[test]
    fn test_deny_fasty_app_data() {
        let p =
            PathBuf::from("/Users/tester/Library/Application Support/com.ixxxxoooo.fasty/fasty.db");
        assert!(is_denied(&p, Some(&home()), AccessKind::Read));
    }

    #[test]
    fn test_system_dirs_write_only() {
        assert!(is_denied(
            Path::new("/usr/local/bin/x"),
            None,
            AccessKind::Write
        ));
        assert!(!is_denied(
            Path::new("/usr/share/dict/words"),
            None,
            AccessKind::Read
        ));
    }

    #[test]
    fn test_symlink_escape_blocked() {
        let dir = tempfile::tempdir().expect("创建临时目录失败");
        let link = dir.path().join("link_to_etc");
        #[cfg(unix)]
        std::os::unix::fs::symlink("/etc", &link).expect("创建软链接失败");
        #[cfg(unix)]
        assert!(guard_path(
            Some("p"),
            &link.join("hosts").to_string_lossy(),
            AccessKind::Read
        )
        .is_err());
    }

    #[test]
    fn test_normal_temp_path_allowed() {
        let dir = tempfile::tempdir().expect("创建临时目录失败");
        let p = dir.path().join("ok.txt");
        assert!(guard_path(Some("p"), &p.to_string_lossy(), AccessKind::Write).is_ok());
    }
}
