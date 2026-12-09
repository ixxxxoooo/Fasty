//! macOS 辅助功能权限诊断
//!
//! TCC 按「代码签名身份 + Bundle ID」记录授权。
//! 开发请用 `pnpm tauri:dev`（Fasty Dev / com.ixxxxoooo.fasty.dev），
//! 正式版为 Fasty / com.ixxxxoooo.fasty，二者在辅助功能列表中分列，可同时勾选。
//! @author ixxxxoooo

use crate::error::AppResult;
use serde::Serialize;

/// 正式版 Bundle ID
pub const BUNDLE_ID_RELEASE: &str = "com.ixxxxoooo.fasty";
/// 开发版 Bundle ID（与 tauri.dev.conf.json 一致）
pub const BUNDLE_ID_DEV: &str = "com.ixxxxoooo.fasty.dev";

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

/// 当前进程用于通知等系统能力的 Bundle ID（优先读 Info.plist）
pub fn current_bundle_id() -> String {
    read_bundle_id().unwrap_or_else(|| {
        if cfg!(debug_assertions) {
            BUNDLE_ID_DEV.to_string()
        } else {
            BUNDLE_ID_RELEASE.to_string()
        }
    })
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
        let display_name = match bundle_id.as_deref() {
            Some(BUNDLE_ID_DEV) => "Fasty Dev",
            Some(BUNDLE_ID_RELEASE) => "Fasty",
            _ if executable_path.contains("Fasty Dev") || executable_path.contains("fasty.dev") => {
                "Fasty Dev"
            }
            _ => "Fasty",
        };

        let hint = if trusted {
            format!("当前进程（{display_name}）已获得辅助功能授权。")
        } else if is_app_bundle {
            format!(
                "当前运行的是 App 包：{display_name}\n{executable_path}\n\
请在「系统设置 → 隐私与安全性 → 辅助功能」中勾选「{display_name}」。\
开发版与正式版名称不同，可同时勾选，互不影响。\
若已勾选仍无效，请先关掉再打开，或移除后重新添加，并完全退出后重启。"
            )
        } else {
            format!(
                "当前运行的是开发二进制（非 .app）：\n{executable_path}\n\n\
建议使用：pnpm tauri:dev（显示名为 Fasty Dev，Bundle ID 为 {BUNDLE_ID_DEV}），\
与正式版 Fasty（{BUNDLE_ID_RELEASE}）在辅助功能列表中分列，可同时授权。\n\n\
解决办法：\n\
1. 在辅助功能列表中「+」添加上面的路径并勾选；或\n\
2. 使用 /Applications/Fasty.app 运行正式版。"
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

#[cfg(not(target_os = "macos"))]
fn read_bundle_id() -> Option<String> {
    None
}

/// 打开系统「辅助功能」设置页
pub fn open_accessibility_settings() -> AppResult<()> {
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
