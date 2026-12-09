// @author ixxxxoooo
//! 系统外观模式切换（深色 ↔ 浅色）

use crate::error::AppResult;
use std::process::Command;

/// 检测当前是否为深色模式
fn is_dark_mode() -> bool {
    let out = Command::new("defaults")
        .args(["read", "-g", "AppleInterfaceStyle"])
        .output();
    match out {
        Ok(o) if o.status.success() => {
            String::from_utf8_lossy(&o.stdout)
                .trim()
                .eq_ignore_ascii_case("Dark")
        }
        _ => false,
    }
}

/// 在深色 / 浅色之间切换（关闭自动跟随）
///
/// # 返回值
/// 成功返回切换后的模式名，失败返回错误信息
pub fn toggle_appearance() -> AppResult<&'static str> {
    // 关闭「自动」以免立刻被系统改回去
    let _ = Command::new("defaults")
        .args([
            "write",
            "-g",
            "AppleInterfaceStyleSwitchesAutomatically",
            "-bool",
            "false",
        ])
        .output();

    let was_dark = is_dark_mode();
    // 直接取反，比先读再写更稳妥
    run_osascript(
        "tell application \"System Events\" to tell appearance preferences to set dark mode to not dark mode",
    )?;
    let next = if was_dark { "light" } else { "dark" };
    log::info!("[theme-switch] 已切换外观: {next}");
    Ok(next)
}

/// 设置 macOS 系统外观
///
/// # 参数
/// - `mode`: `light` | `dark`
pub fn set_appearance(mode: &str) -> AppResult<()> {
    let script = match mode {
        "dark" => {
            "tell application \"System Events\" to tell appearance preferences to set dark mode to true"
        }
        "light" => {
            "tell application \"System Events\" to tell appearance preferences to set dark mode to false"
        }
        _ => return Err(format!("未知外观模式: {mode}").into()),
    };
    run_osascript(script)?;
    log::info!("[theme-switch] 已切换外观: {mode}");
    Ok(())
}

/// 执行 AppleScript
fn run_osascript(script: &str) -> AppResult<()> {
    let out = Command::new("osascript")
        .args(["-e", script])
        .output()
        .map_err(|e| format!("osascript 执行失败: {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!(
            "切换外观失败（请在「系统设置 → 隐私与安全性 → 自动化」允许 Fasty 控制「系统事件」）: {err}"
        ).into());
    }
    Ok(())
}
