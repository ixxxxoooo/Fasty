// @author ixxxxoooo
//! macOS 系统控制动作（Alfred System Commands 一期）
//!
//! 白名单分发：屏保、废纸篓、锁屏、睡眠、重启、关机、全部弹出等。
//! 危险操作（清空废纸篓 / 注销 / 重启 / 关机）执行前弹出原生确认框。

use crate::error::AppResult;
use std::process::Command;

/// 需要用户确认的危险命令
const CONFIRM_REQUIRED: &[&str] = &["emptytrash", "logout", "restart", "shutdown"];

/// 合法命令白名单
const KNOWN_COMMANDS: &[&str] = &[
    "screensaver",
    "trash",
    "emptytrash",
    "logout",
    "sleep",
    "sleepdisplays",
    "lock",
    "restart",
    "shutdown",
    "ejectall",
];

/// 规范化命令码（去空白、小写）；未知命令返回 None
///
/// # 参数
/// - `command`: 原始命令字符串（可含大小写与空白）
///
/// # 返回值
/// 白名单内的标准 code，或 None
pub fn normalize_command(command: &str) -> Option<&'static str> {
    let trimmed = command.trim().to_ascii_lowercase();
    if trimmed.is_empty() {
        return None;
    }
    KNOWN_COMMANDS
        .iter()
        .copied()
        .find(|c| *c == trimmed.as_str())
}

/// 执行系统控制命令
///
/// # 参数
/// - `command`: feature code（如 `lock`、`sleep`、`emptytrash`）
///
/// # 返回值
/// - `Ok(Some(msg))`：成功，附带通知文案
/// - `Ok(None)`：用户取消确认对话框（不弹错误通知）
/// - `Err(msg)`：失败，应弹出错误通知
pub fn run(command: &str) -> AppResult<Option<String>> {
    let code = normalize_command(command).ok_or_else(|| format!("未知系统命令: {command}"))?;

    if !crate::services::system_control_index::is_command_enabled(code) {
        return Err(format!("命令「{code}」已在系统控制中关闭").into());
    }

    if CONFIRM_REQUIRED.contains(&code) && !confirm_action(code)? {
        log::info!("[system-control] 用户取消: {code}");
        return Ok(None);
    }

    let msg = match code {
        "screensaver" => start_screensaver()?,
        "trash" => show_trash()?,
        "emptytrash" => empty_trash()?,
        "logout" => log_out()?,
        "sleep" => sleep_system()?,
        "sleepdisplays" => sleep_displays()?,
        "lock" => lock_screen()?,
        "restart" => restart_system()?,
        "shutdown" => shut_down()?,
        "ejectall" => eject_all()?,
        _ => return Err(format!("未实现的系统命令: {code}").into()),
    };
    Ok(Some(msg))
}

/// 按系统语言返回中英文案
fn msg(zh: &str, en: &str) -> String {
    if prefer_chinese() {
        zh.to_string()
    } else {
        en.to_string()
    }
}

/// 是否优先使用中文文案（根据系统语言）
pub fn prefer_chinese_locale() -> bool {
    prefer_chinese()
}

/// 是否优先使用中文文案（根据系统语言）
fn prefer_chinese() -> bool {
    let out = Command::new("defaults")
        .args(["read", "-g", "AppleLanguages"])
        .output();
    match out {
        Ok(o) if o.status.success() => {
            let s = String::from_utf8_lossy(&o.stdout);
            s.contains("zh")
        }
        _ => false,
    }
}

/// 危险操作确认文案
fn confirm_message(code: &str) -> (&'static str, &'static str) {
    let zh = prefer_chinese();
    match (code, zh) {
        ("emptytrash", true) => ("确定要清空废纸篓吗？此操作不可撤销。", "清空废纸篓"),
        ("emptytrash", false) => (
            "Are you sure you want to empty the Trash? This cannot be undone.",
            "Empty Trash",
        ),
        ("logout", true) => ("确定要注销当前用户吗？", "注销"),
        ("logout", false) => ("Are you sure you want to log out?", "Log Out"),
        ("restart", true) => ("确定要重启 Mac 吗？", "重启"),
        ("restart", false) => ("Are you sure you want to restart your Mac?", "Restart"),
        ("shutdown", true) => ("确定要关机吗？", "关机"),
        ("shutdown", false) => ("Are you sure you want to shut down your Mac?", "Shut Down"),
        (_, true) => ("确定要继续吗？", "确认"),
        (_, false) => ("Are you sure you want to continue?", "Confirm"),
    }
}

/// 弹出原生确认对话框；用户点确认返回 true，取消返回 false
fn confirm_action(code: &str) -> AppResult<bool> {
    let (message, title) = confirm_message(code);
    let (ok_btn, cancel_btn) = if prefer_chinese() {
        ("确定", "取消")
    } else {
        ("OK", "Cancel")
    };

    // 转义双引号，避免 AppleScript 注入
    let message = message.replace('\\', "\\\\").replace('"', "\\\"");
    let title = title.replace('\\', "\\\\").replace('"', "\\\"");

    let script = format!(
        r#"display dialog "{message}" with title "{title}" buttons {{"{cancel_btn}", "{ok_btn}"}} default button "{cancel_btn}" with icon caution"#
    );

    let out = Command::new("osascript")
        .args(["-e", &script])
        .output()
        .map_err(|e| format!("确认对话框失败: {e}"))?;

    if out.status.success() {
        Ok(true)
    } else {
        // 用户点取消或关闭窗口：osascript 非 0
        Ok(false)
    }
}

/// 执行 AppleScript
fn run_osascript(script: &str) -> AppResult<()> {
    let out = Command::new("osascript")
        .args(["-e", script])
        .output()
        .map_err(|e| format!("osascript 执行失败: {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        // -128 = userCanceledErr：取消、无对象可操作，或自动化权限被拒
        if err.contains("-128") {
            return Err(msg(
                "操作无法完成（可能已取消、目标为空，或缺少自动化权限）。请到「系统设置 → 隐私与安全性 → 自动化」允许 Fasty 控制 Finder / 系统事件。",
                "Operation could not complete (canceled, nothing to act on, or missing Automation permission). Allow Fasty to control Finder / System Events in System Settings → Privacy & Security → Automation.",
            ).into());
        }
        return Err(format!(
            "{}: {err}",
            msg(
                "系统操作失败（请允许 Fasty 控制 Finder / 系统事件）",
                "System action failed (allow Fasty to control Finder / System Events)"
            )
        )
        .into());
    }
    Ok(())
}

/// 启动屏幕保护
fn start_screensaver() -> AppResult<String> {
    let out = Command::new("open")
        .args(["-a", "ScreenSaverEngine"])
        .output()
        .map_err(|e| format!("启动屏保失败: {e}"))?;
    if !out.status.success() {
        // 回退：直接打开系统路径
        let out2 = Command::new("open")
            .arg("/System/Library/CoreServices/ScreenSaverEngine.app")
            .output()
            .map_err(|e| format!("启动屏保失败: {e}"))?;
        if !out2.status.success() {
            let err = String::from_utf8_lossy(&out2.stderr);
            return Err(format!("启动屏保失败: {err}").into());
        }
    }
    log::info!("[system-control] 已启动屏保");
    Ok(msg("已启动屏幕保护", "Screen Saver started"))
}

/// 在 Finder / 访达中打开废纸篓（优先 open 路径，无需自动化）
fn show_trash() -> AppResult<String> {
    let trash = home_trash_dir()?;
    let out = Command::new("open")
        .arg(&trash)
        .output()
        .map_err(|e| format!("打开废纸篓失败: {e}"))?;
    if !out.status.success() {
        // 回退 Finder
        run_osascript(r#"tell application "Finder" to open trash"#)?;
        let _ = Command::new("osascript")
            .args(["-e", r#"tell application "Finder" to activate"#])
            .output();
    }
    log::info!("[system-control] 已打开废纸篓");
    Ok(msg("已打开废纸篓", "Trash opened"))
}

/// 用户主目录废纸篓路径
fn home_trash_dir() -> AppResult<std::path::PathBuf> {
    let home = std::env::var("HOME")
        .map_err(|_| msg("无法获取用户目录", "Cannot resolve home directory"))?;
    Ok(std::path::PathBuf::from(home).join(".Trash"))
}

/// 通过文件系统统计废纸篓条目（不依赖 Finder 自动化）
fn trash_item_count_fs() -> AppResult<u64> {
    let trash = home_trash_dir()?;
    if !trash.exists() {
        return Ok(0);
    }
    let mut count = 0u64;
    let entries = std::fs::read_dir(&trash).map_err(|e| format!("读取废纸篓失败: {e}"))?;
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        // 忽略隐藏元数据
        if name == ".DS_Store" || name.starts_with("._") {
            continue;
        }
        count += 1;
    }
    Ok(count)
}

/// 通过文件系统清空废纸篓
fn empty_trash_fs() -> AppResult<u64> {
    let trash = home_trash_dir()?;
    if !trash.exists() {
        return Ok(0);
    }
    let mut removed = 0u64;
    let entries = std::fs::read_dir(&trash).map_err(|e| format!("读取废纸篓失败: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name == ".DS_Store" || name.starts_with("._") {
            continue;
        }
        let result = if path.is_dir() {
            std::fs::remove_dir_all(&path)
        } else {
            std::fs::remove_file(&path)
        };
        match result {
            Ok(()) => removed += 1,
            Err(e) => log::warn!("[system-control] 删除废纸篓项失败 {}: {e}", path.display()),
        }
    }
    Ok(removed)
}

/// 清空废纸篓（先文件系统计数；空则直接提示，避免 Finder 对空废纸篓报 -128）
fn empty_trash() -> AppResult<String> {
    let fs_count = trash_item_count_fs().unwrap_or(0);
    if fs_count == 0 {
        log::info!("[system-control] 废纸篓已空（文件系统）");
        return Ok(msg("废纸篓已空，无需清空", "Trash is already empty"));
    }

    // 有内容时优先走 Finder（处理权限/锁定文件更完整）
    match run_osascript(r#"tell application "Finder" to empty trash"#) {
        Ok(()) => {
            log::info!("[system-control] 已清空废纸篓（Finder）");
            return Ok(msg("已清空废纸篓", "Trash emptied"));
        }
        Err(e) => {
            log::warn!("[system-control] Finder 清空失败，回退文件系统: {e}");
        }
    }

    let removed = empty_trash_fs()?;
    if removed == 0 {
        return Err(msg(
            "清空废纸篓失败，部分文件可能受保护。可在「自动化」中允许 Fasty 控制 Finder 后重试。",
            "Failed to empty Trash; some items may be protected. Allow Fasty to control Finder in Automation, then retry.",
        ).into());
    }
    log::info!("[system-control] 已清空废纸篓（文件系统）: {removed} 项");
    Ok(msg(
        &format!("已清空废纸篓（{removed} 项）"),
        &format!("Trash emptied ({removed} items)"),
    ))
}

/// 注销当前用户
fn log_out() -> AppResult<String> {
    run_osascript(r#"tell application "System Events" to log out"#)?;
    log::info!("[system-control] 已请求注销");
    Ok(msg("已请求注销", "Log out requested"))
}

/// 系统睡眠
fn sleep_system() -> AppResult<String> {
    let out = Command::new("pmset")
        .arg("sleepnow")
        .output()
        .map_err(|e| format!("睡眠失败: {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("睡眠失败: {err}").into());
    }
    log::info!("[system-control] 已请求睡眠");
    Ok(msg("已进入睡眠", "Sleeping"))
}

/// 关闭显示器（不睡眠整机）
fn sleep_displays() -> AppResult<String> {
    let out = Command::new("pmset")
        .arg("displaysleepnow")
        .output()
        .map_err(|e| format!("关闭显示器失败: {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("关闭显示器失败: {err}").into());
    }
    log::info!("[system-control] 已关闭显示器");
    Ok(msg("已关闭显示器", "Displays sleeping"))
}

/// 锁屏（进入登录界面）
fn lock_screen() -> AppResult<String> {
    // 优先 CGSession -suspend（经典锁屏）
    let cg = "/System/Library/CoreServices/Menu Extras/User.menu/Contents/Resources/CGSession";
    let out = Command::new(cg).arg("-suspend").output();
    if let Ok(o) = out {
        if o.status.success() {
            log::info!("[system-control] 已锁屏 (CGSession)");
            return Ok(msg("已锁屏", "Screen locked"));
        }
    }

    // 回退：Control+Command+Q
    run_osascript(
        r#"tell application "System Events" to keystroke "q" using {command down, control down}"#,
    )?;
    log::info!("[system-control] 已锁屏 (快捷键)");
    Ok(msg("已锁屏", "Screen locked"))
}

/// 重启
fn restart_system() -> AppResult<String> {
    run_osascript(r#"tell application "System Events" to restart"#)?;
    log::info!("[system-control] 已请求重启");
    Ok(msg("已请求重启", "Restart requested"))
}

/// 关机
fn shut_down() -> AppResult<String> {
    run_osascript(r#"tell application "System Events" to shut down"#)?;
    log::info!("[system-control] 已请求关机");
    Ok(msg("已请求关机", "Shut down requested"))
}

/// Alfred 默认排除卷名（精确匹配，大小写不敏感）
const EJECT_EXCLUDE_EXACT: &[&str] = &["Macintosh HD", "MobileBackups"];

/// 额外保护：系统 APFS 数据卷等（不可弹出）
const EJECT_EXCLUDE_EXACT_EXTRA: &[&str] = &[
    "Macintosh HD - Data",
    "Preboot",
    "Recovery",
    "VM",
    "Update",
    "Hardware",
    "iSCPreboot",
    "xarts",
    "home",
];

/// 前缀通配排除（对应 Alfred `com.apple.TimeMachine*`）
const EJECT_EXCLUDE_PREFIXES: &[&str] = &["com.apple.TimeMachine"];

/// 列出真正可弹出的用户卷（/Volumes + diskutil，不信 Finder 的 UUID 伪卷）
fn list_ejectable_disk_names() -> AppResult<Vec<String>> {
    let entries = std::fs::read_dir("/Volumes").map_err(|e| format!("读取 /Volumes 失败: {e}"))?;
    let mut names = Vec::new();

    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.is_empty() || name.starts_with('.') {
            continue;
        }
        // 启动盘符号链接等
        if name == "Macintosh HD" {
            continue;
        }
        if is_eject_excluded(&name) {
            log::debug!("[system-control] 排除受保护卷名: {name}");
            continue;
        }
        if is_uuid_like_volume_name(&name) {
            log::debug!("[system-control] 排除 UUID 伪卷: {name}");
            continue;
        }
        let path = format!("/Volumes/{name}");
        match classify_volume_for_eject(&path) {
            VolumeEjectClass::Allow => names.push(name),
            VolumeEjectClass::Deny(reason) => {
                log::debug!("[system-control] 跳过卷 {name}: {reason}");
            }
        }
    }

    Ok(names)
}

/// 卷是否允许被 ejectall 弹出
#[derive(Debug, PartialEq, Eq)]
enum VolumeEjectClass {
    Allow,
    Deny(&'static str),
}

/// 用 diskutil 判断是否为外部/可移除/可弹出镜像（排除内部系统卷）
fn classify_volume_for_eject(path: &str) -> VolumeEjectClass {
    let out = Command::new("diskutil").args(["info", path]).output();
    let Ok(out) = out else {
        return VolumeEjectClass::Deny("diskutil 执行失败");
    };
    if !out.status.success() {
        return VolumeEjectClass::Deny("diskutil info 失败");
    }
    let text = String::from_utf8_lossy(&out.stdout);
    let internal = diskutil_bool_field(&text, "Internal");
    let removable = diskutil_bool_field(&text, "Removable Media");
    let ejectable = diskutil_bool_field(&text, "Ejectable");

    // 内部盘一律不弹
    if internal == Some(true) {
        return VolumeEjectClass::Deny("内部磁盘");
    }
    // 可移除介质，或明确可弹出的外部/镜像卷
    if removable == Some(true) || ejectable == Some(true) {
        return VolumeEjectClass::Allow;
    }
    VolumeEjectClass::Deny("非可移除/不可弹出")
}

/// 解析 `diskutil info` 文本中的 Yes/No 字段
fn diskutil_bool_field(info: &str, key: &str) -> Option<bool> {
    for line in info.lines() {
        let line = line.trim();
        // 例如: "Internal: Yes" / "Removable Media: Removable"
        if let Some(rest) = line.strip_prefix(key) {
            let rest = rest.trim_start_matches(':').trim();
            let lower = rest.to_ascii_lowercase();
            if lower == "yes" || lower == "removable" || lower == "true" {
                return Some(true);
            }
            if lower == "no" || lower == "fixed" || lower == "false" || lower == "not removable" {
                return Some(false);
            }
        }
    }
    None
}

/// Finder 有时把 APFS 系统卷显示成 UUID 名且 ejectable=true，必须排除
fn is_uuid_like_volume_name(name: &str) -> bool {
    let parts: Vec<&str> = name.split('-').collect();
    if parts.len() != 5 {
        return false;
    }
    let lens = [8usize, 4, 4, 4, 12];
    parts
        .iter()
        .zip(lens.iter())
        .all(|(p, &n)| p.len() == n && p.chars().all(|c| c.is_ascii_hexdigit()))
}

/// 解析 AppleScript 返回的磁盘名列表（逗号分隔或单行）
/// 当前 eject 路径走 `/Volumes` + diskutil，此解析仅供单测覆盖
#[cfg(test)]
fn parse_applescript_name_list(raw: &str) -> Vec<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    trimmed
        .split(", ")
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// 判断卷名是否在排除列表中（对齐 Alfred Exclude + 系统卷保护）
///
/// 规则：
/// - 精确：`Macintosh HD`、`MobileBackups`、以及 APFS 系统卷
/// - 前缀：`com.apple.TimeMachine*`
/// - 模式：`[0-9]*-[0-9]*-[0-9]*-*.backup`（本地/备份卷名）
/// - UUID 形态卷名（Finder 伪可弹出卷）
///
/// # 参数
/// - `name`: 卷显示名
///
/// # 返回值
/// 应排除（不可弹出）时返回 true
pub fn is_eject_excluded(name: &str) -> bool {
    let name = name.trim();
    if name.is_empty() {
        return true;
    }

    if is_uuid_like_volume_name(name) {
        return true;
    }

    let lower = name.to_ascii_lowercase();

    for exact in EJECT_EXCLUDE_EXACT
        .iter()
        .chain(EJECT_EXCLUDE_EXACT_EXTRA.iter())
    {
        if lower == exact.to_ascii_lowercase() {
            return true;
        }
    }

    for prefix in EJECT_EXCLUDE_PREFIXES {
        if lower.starts_with(&prefix.to_ascii_lowercase()) {
            return true;
        }
    }

    // Alfred: [0-9]*-[0-9]*-[0-9]*-*.backup
    if is_time_machine_backup_name(name) {
        return true;
    }

    false
}

/// 匹配 Alfred 排除模式 `[0-9]*-[0-9]*-[0-9]*-*.backup`
fn is_time_machine_backup_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    if !lower.ends_with(".backup") {
        return false;
    }
    let stem = &lower[..lower.len() - ".backup".len()];
    let parts: Vec<&str> = stem.splitn(4, '-').collect();
    if parts.len() < 4 {
        return false;
    }
    // 前三段需为数字序列（可为空，对齐 [0-9]*）
    parts[0].chars().all(|c| c.is_ascii_digit())
        && parts[1].chars().all(|c| c.is_ascii_digit())
        && parts[2].chars().all(|c| c.is_ascii_digit())
}

/// 弹出单个磁盘（优先 diskutil，回退 Finder）
fn eject_disk_by_name(name: &str) -> AppResult<()> {
    let path = format!("/Volumes/{name}");
    let out = Command::new("diskutil")
        .args(["eject", &path])
        .output()
        .map_err(|e| format!("diskutil eject 失败: {e}"))?;
    if out.status.success() {
        return Ok(());
    }
    // 回退 Finder
    let safe = name.replace('\\', "\\\\").replace('"', "\\\"");
    let script = format!(r#"tell application "Finder" to eject disk "{safe}""#);
    run_osascript(&script)?;
    Ok(())
}

/// 弹出全部可弹出磁盘（排除系统盘 / Time Machine / UUID 伪卷）
fn eject_all() -> AppResult<String> {
    let names = list_ejectable_disk_names()?;
    let mut ejected = 0usize;
    let mut failed = 0usize;
    let mut ejected_names: Vec<String> = Vec::new();

    for name in names {
        match eject_disk_by_name(&name) {
            Ok(()) => {
                log::info!("[system-control] 已弹出: {name}");
                ejected_names.push(name);
                ejected += 1;
            }
            Err(e) => {
                log::warn!("[system-control] 弹出失败 ({name}): {e}");
                failed += 1;
            }
        }
    }

    log::info!("[system-control] ejectall 完成: 弹出 {ejected}，失败 {failed}");

    if ejected == 0 && failed == 0 {
        return Ok(msg(
            "没有可弹出的磁盘（仅处理 U 盘 / 外置盘 / 镜像；系统卷已排除）",
            "No ejectable volumes (only USB / external / disk images; system volumes excluded)",
        ));
    }
    if ejected == 0 && failed > 0 {
        return Err(msg(
            &format!("弹出失败（{failed} 个）。请检查自动化权限或磁盘是否正被占用。"),
            &format!("Eject failed ({failed}). Check Automation permission or whether volumes are in use."),
        ).into());
    }

    let names_preview = ejected_names.join("、");
    if failed > 0 {
        return Ok(msg(
            &format!("已弹出 {ejected} 个：{names_preview}；{failed} 个失败"),
            &format!("Ejected {ejected}: {names_preview}; {failed} failed"),
        ));
    }
    Ok(msg(
        &format!("已弹出 {ejected} 个：{names_preview}"),
        &format!("Ejected {ejected}: {names_preview}"),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_accepts_known_commands() {
        assert_eq!(normalize_command("lock"), Some("lock"));
        assert_eq!(normalize_command(" Sleep "), Some("sleep"));
        assert_eq!(normalize_command("EMPTYTRASH"), Some("emptytrash"));
        assert_eq!(normalize_command("ejectall"), Some("ejectall"));
    }

    #[test]
    fn normalize_rejects_unknown() {
        assert_eq!(normalize_command(""), None);
        assert_eq!(normalize_command("eject"), None);
        assert_eq!(normalize_command("rm -rf"), None);
        assert_eq!(normalize_command("shutdown; reboot"), None);
    }

    #[test]
    fn confirm_required_set() {
        assert!(CONFIRM_REQUIRED.contains(&"emptytrash"));
        assert!(CONFIRM_REQUIRED.contains(&"logout"));
        assert!(CONFIRM_REQUIRED.contains(&"restart"));
        assert!(CONFIRM_REQUIRED.contains(&"shutdown"));
        assert!(!CONFIRM_REQUIRED.contains(&"lock"));
        assert!(!CONFIRM_REQUIRED.contains(&"sleep"));
    }

    #[test]
    fn eject_excludes_alfred_defaults() {
        assert!(is_eject_excluded("Macintosh HD"));
        assert!(is_eject_excluded("macintosh hd"));
        assert!(is_eject_excluded("MobileBackups"));
        assert!(is_eject_excluded("com.apple.TimeMachine.localsnapshots"));
        assert!(is_eject_excluded("com.apple.TimeMachine.foo"));
        assert!(is_eject_excluded("2024-01-15-123456.backup"));
        assert!(is_eject_excluded("0-0-0-x.backup"));
        assert!(is_eject_excluded("17FD0954-36E1-5F0C-980D-21950F16407C"));
        assert!(is_uuid_like_volume_name(
            "F7A11CC9-0378-57B3-B30E-0F29FA6BB5B7"
        ));
    }

    #[test]
    fn eject_excludes_system_extra() {
        assert!(is_eject_excluded("Macintosh HD - Data"));
        assert!(is_eject_excluded("Preboot"));
        assert!(is_eject_excluded("Hardware"));
        assert!(is_eject_excluded(""));
    }

    #[test]
    fn eject_allows_removable_volumes() {
        assert!(!is_eject_excluded("Untitled"));
        assert!(!is_eject_excluded("USB Drive"));
        assert!(!is_eject_excluded("SanDisk"));
        assert!(!is_eject_excluded("backup-notes")); // 非日期三段式
        assert!(!is_eject_excluded("my.backup")); // 缺少日期段
        assert!(!is_uuid_like_volume_name("USB-DRIVE"));
    }

    #[test]
    fn diskutil_bool_field_parses() {
        let info = "   Internal:                No\n   Removable Media:         Removable\n   Ejectable:               Yes\n";
        assert_eq!(diskutil_bool_field(info, "Internal"), Some(false));
        assert_eq!(diskutil_bool_field(info, "Removable Media"), Some(true));
        assert_eq!(diskutil_bool_field(info, "Ejectable"), Some(true));
    }

    #[test]
    fn parse_applescript_names() {
        assert_eq!(
            parse_applescript_name_list("USB Drive, SD Card"),
            vec!["USB Drive".to_string(), "SD Card".to_string()]
        );
        assert!(parse_applescript_name_list("").is_empty());
        assert_eq!(
            parse_applescript_name_list("Untitled\n"),
            vec!["Untitled".to_string()]
        );
    }
}
