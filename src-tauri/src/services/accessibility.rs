//! macOS 辅助功能权限诊断
//!
//! TCC 按「代码签名身份」记录授权。开发版 `target/debug/fasty` 与
//! `/Applications/Fasty.app` 签名哈希不同，勾选其中一个不会自动覆盖另一个。
//! @author ixxxxoooo

use serde::Serialize;

/// 辅助功能权限诊断结果
#[derive(Debug, Clone, Serialize)]
pub struct AccessibilityStatus {
    /// 当前进程是否已被 AXIsProcessTrusted 认定为可信
    pub trusted: bool,
    /// 当前可执行文件绝对路径
    pub executable_path: String,
    /// 是否位于 .app/Contents/MacOS 内（安装包形态）
    pub is_app_bundle: bool,
    /// Bundle Identifier（若能读到）
    pub bundle_id: Option<String>,
    /// 给用户看的排查说明
    pub hint: String,
}

/// 查询当前进程的辅助功能授权与运行身份
pub fn get_accessibility_status() -> AccessibilityStatus {
    #[cfg(target_os = "macos")]
    {
        let trusted = macos_accessibility_client::accessibility::application_is_trusted();
        let executable_path = std::env::current_exe()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|_| "(unknown)".into());
        let is_app_bundle = executable_path.contains(".app/Contents/MacOS/");
        let bundle_id = read_bundle_id();

        let hint = if trusted {
            "当前进程已获得辅助功能授权。".into()
        } else if is_app_bundle {
            format!(
                "当前运行的是 App 包内二进制：{executable_path}。\
请在「系统设置 → 隐私与安全性 → 辅助功能」中勾选 Fasty；\
若已勾选仍无效，请先关掉开关再打开，或移除后重新添加，然后完全退出 Fasty 再启动。"
            )
        } else {
            format!(
                "当前运行的是开发版二进制（非 .app）：\n{executable_path}\n\n\
macOS 按「代码签名身份」分别授权。你在设置里勾选的若是 /Applications/Fasty.app，\
与当前进程不是同一个身份，因此检测为未授权。\n\n\
解决办法：\n\
1. 在辅助功能列表中「+」添加上面的 debug/fasty 路径并勾选；或\n\
2. 使用安装版 /Applications/Fasty.app 运行（与设置中勾选的一致）。"
            )
        };

        log::info!(
            "[a11y] trusted={trusted}, is_app_bundle={is_app_bundle}, path={executable_path}, bundle_id={bundle_id:?}"
        );

        AccessibilityStatus {
            trusted,
            executable_path,
            is_app_bundle,
            bundle_id,
            hint,
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        AccessibilityStatus {
            trusted: true,
            executable_path: String::new(),
            is_app_bundle: false,
            bundle_id: None,
            hint: "非 macOS，无需辅助功能授权。".into(),
        }
    }
}

/// 尝试读取主 Bundle Identifier
#[cfg(target_os = "macos")]
fn read_bundle_id() -> Option<String> {
    // 优先环境 / Info：通过 mdls 或 defaults 不一定可靠；用 CFBundle
    // 简化：从路径推断 .app 后读 Info.plist 的 CFBundleIdentifier
    let exe = std::env::current_exe().ok()?;
    let exe_str = exe.to_string_lossy();
    let idx = exe_str.find(".app/Contents/MacOS/")?;
    let app_path = &exe_str[..=idx + 3]; // 包含 .app
    let plist = format!("{app_path}/Contents/Info.plist");
    let output = std::process::Command::new("/usr/bin/defaults")
        .args(["read", &plist, "CFBundleIdentifier"])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let id = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if id.is_empty() {
        None
    } else {
        Some(id)
    }
}

/// 打开系统「辅助功能」设置页
pub fn open_accessibility_settings() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        // Sequoia / Sonoma 通用 deep link；失败再回退旧路径
        let urls = [
            "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
            "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Accessibility",
        ];
        for url in urls {
            let status = std::process::Command::new("open")
                .arg(url)
                .status()
                .map_err(|e| format!("打开系统设置失败: {e}"))?;
            if status.success() {
                return Ok(());
            }
        }
        Err("无法打开辅助功能设置页".into())
    }
    #[cfg(not(target_os = "macos"))]
    {
        Err("仅 macOS 支持".into())
    }
}
