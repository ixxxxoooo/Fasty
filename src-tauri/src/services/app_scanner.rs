// @author ixxxxoooo
//! macOS 应用扫描器 — 扫描本地 .app 并注册到搜索引擎

use crate::services::lock_util::LockRecover;
use crate::models::AppInfo;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

/// 应用扫描器实例
pub struct AppScanner {
    apps: Vec<AppInfo>,
}

static APP_SCANNER: OnceLock<Mutex<AppScanner>> = OnceLock::new();
/// 应用图标内存缓存（path -> base64 PNG）
static ICON_CACHE: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();

impl AppScanner {
    /// 创建空的应用扫描器
    pub fn new() -> Self {
        Self { apps: Vec::new() }
    }

    /// 不应出现在搜索结果中的系统内部应用
    const HIDDEN_APPS: &'static [&'static str] = &[
        "AddressBookUrlForwarder",
        "AirPlayUIAgent",
        "AirPort Base Station Agent",
        "AppleFileServer",
        "AVB Audio Configuration",
        "BluetoothSetupAssistant",
        "Boot Camp Assistant",
        "CertificateAssistant",
        "CoreLocationAgent",
        "CoreServicesUIAgent",
        "CrashReporterSupportHelper",
        "Directory Utility",
        "DiscHelper",
        "DiskImageMounter",
        "Expansion Slot Utility",
        "FileMerge",
        "Folder Actions Dispatcher",
        "Help Viewer",
        "HelpViewer",
        "Image Events",
        "IOBluetoothUSBDFU",
        "Jar Launcher",
        "Java Web Start",
        "LocationMenu",
        "ManagedClient",
        "MRT",
        "NetAuthAgent",
        "NetworkDiagnostics",
        "ODSAgent",
        "OBEXAgent",
        "OOBE",
        "PackageKit Install Daemon",
        "Pass Viewer",
        "PowerChime",
        "Problem Reporter",
        "ProblemReporter",
        "rcd",
        "ScreenReaderUIServer",
        "SecurityFixer",
        "SocialPushAgent",
        "SpeechFeedbackWindow",
        "Spotlight",
        "System Image Utility",
        "SystemUIServer",
        "UAUPluginHost",
        "UnmountAssistantAgent",
        "UserNotificationCenter",
        "WiFiAgent",
        "WiFiVelocityAgent",
        "WirelessDiagnosticsSupport",
        "ZoomInstructionView",
    ];

    /// 扫描所有 macOS 应用目录
    pub fn scan(&mut self) {
        log::info!("开始扫描 macOS 应用目录");
        let start = std::time::Instant::now();

        let dirs = vec![
            "/Applications".to_string(),
            "/System/Applications".to_string(),
            format!("{}/Applications", std::env::var("HOME").unwrap_or_default()),
        ];

        self.apps.clear();
        for dir in &dirs {
            self.scan_directory(dir);
        }

        // 去重（按 path）
        self.apps
            .sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        self.apps.dedup_by(|a, b| a.path == b.path);

        log::info!(
            "应用扫描完成，共 {} 个应用，耗时 {:?}",
            self.apps.len(),
            start.elapsed()
        );
    }

    /// 扫描单个目录（仅一层，不递归进入 .app 内部）
    ///
    /// # 参数
    /// - `dir`: 待扫描目录路径
    fn scan_directory(&mut self, dir: &str) {
        let path = std::path::Path::new(dir);
        if !path.exists() {
            log::debug!("应用目录不存在，跳过: {dir}");
            return;
        }

        if let Ok(entries) = std::fs::read_dir(path) {
            for entry in entries.flatten() {
                let entry_path = entry.path();
                if entry_path.extension().and_then(|e| e.to_str()) == Some("app") {
                    match Self::read_app_info(&entry_path) {
                        Some(app) => self.apps.push(app),
                        None => log::debug!(
                            "无法读取应用信息: {}",
                            entry_path.to_string_lossy()
                        ),
                    }
                }
            }
        } else {
            log::warn!("读取应用目录失败: {dir}");
        }
    }

    /// 读取 .app 的 Info.plist 提取应用信息
    ///
    /// # 参数
    /// - `app_path`: .app 包路径
    ///
    /// # 返回值
    /// 解析成功返回 AppInfo，否则 None（系统内部应用自动跳过）
    fn read_app_info(app_path: &std::path::Path) -> Option<AppInfo> {
        // 过滤隐藏应用
        let stem = app_path.file_stem()?.to_str()?;
        if Self::HIDDEN_APPS.contains(&stem) {
            return None;
        }

        let plist_path = app_path.join("Contents/Info.plist");
        if !plist_path.exists() {
            return None;
        }

        let plist_data = plist::Value::from_file(&plist_path).ok()?;
        let dict = plist_data.as_dictionary()?;

        // 过滤没有正常 UI 的后台应用
        let is_agent = dict
            .get("LSUIElement")
            .and_then(|v| v.as_boolean().or_else(|| v.as_string().map(|s| s == "1")))
            .unwrap_or(false);
        let is_bg_only = dict
            .get("LSBackgroundOnly")
            .and_then(|v| v.as_boolean().or_else(|| v.as_string().map(|s| s == "1")))
            .unwrap_or(false);
        if is_agent || is_bg_only {
            return None;
        }

        let name = dict
            .get("CFBundleDisplayName")
            .or_else(|| dict.get("CFBundleName"))
            .and_then(|v| v.as_string())
            .unwrap_or(stem)
            .to_string();

        let bundle_id = dict
            .get("CFBundleIdentifier")
            .and_then(|v| v.as_string())
            .map(|s| s.to_string());

        Some(AppInfo {
            name,
            path: app_path.to_string_lossy().to_string(),
            bundle_id,
            icon_base64: None,
        })
    }

    /// 获取应用列表
    ///
    /// # 返回值
    /// 已扫描的应用列表引用
    pub fn get_apps(&self) -> &[AppInfo] {
        &self.apps
    }

    /// 注册到搜索引擎
    pub fn register_to_search_engine(&self) {
        let engine = crate::services::search_engine::get_search_engine();
        let mut engine = engine.write().expect("搜索引擎锁被污染");
        engine.register_apps(&self.apps);
    }
}

impl Default for AppScanner {
    fn default() -> Self {
        Self::new()
    }
}

/// 获取全局应用扫描器
pub fn get_app_scanner() -> &'static Mutex<AppScanner> {
    APP_SCANNER.get_or_init(|| Mutex::new(AppScanner::new()))
}

/// 获取图标缓存
fn get_icon_cache() -> &'static Mutex<HashMap<String, String>> {
    ICON_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// 初始化应用扫描（扫描并注册到搜索引擎）
pub fn init_app_scanner() {
    let scanner = get_app_scanner();
    let mut scanner = scanner.lock_or_recover();
    scanner.scan();
    scanner.register_to_search_engine();
}

/// 获取应用图标的 base64 PNG（带内存缓存）
///
/// # 参数
/// - `app_path`: .app 包路径
///
/// # 返回值
/// base64 编码的 PNG 图标，失败返回 None
pub fn get_app_icon_base64(app_path: &str) -> Option<String> {
    // 先查内存缓存
    if let Ok(cache) = get_icon_cache().lock() {
        if let Some(cached) = cache.get(app_path) {
            log::debug!("命中应用图标缓存: {app_path}");
            return Some(cached.clone());
        }
    }

    let icon = extract_app_icon_base64(app_path)?;

    if let Ok(mut cache) = get_icon_cache().lock() {
        cache.insert(app_path.to_string(), icon.clone());
    }

    Some(icon)
}

/// 使用 sips 将 .icns 转换为 PNG 并 base64 编码
///
/// # 参数
/// - `app_path`: .app 包路径
///
/// # 返回值
/// base64 编码的 PNG 图标，失败返回 None
fn extract_app_icon_base64(app_path: &str) -> Option<String> {
    use base64::Engine as _;

    let app_path = std::path::Path::new(app_path);
    let plist_path = app_path.join("Contents/Info.plist");

    let plist_data = plist::Value::from_file(&plist_path).ok()?;
    let dict = plist_data.as_dictionary()?;

    let icon_file = dict
        .get("CFBundleIconFile")
        .or_else(|| dict.get("CFBundleIconName"))
        .and_then(|v| v.as_string())?;

    let icon_file = if icon_file.ends_with(".icns") {
        icon_file.to_string()
    } else {
        format!("{icon_file}.icns")
    };

    let icon_path = app_path.join("Contents/Resources").join(&icon_file);
    if !icon_path.exists() {
        log::debug!("应用图标文件不存在: {}", icon_path.to_string_lossy());
        return None;
    }

    let temp_png = std::env::temp_dir().join(format!(
        "fasty_icon_{}.png",
        app_path.file_stem()?.to_str()?
    ));

    let output = std::process::Command::new("sips")
        .args(["-s", "format", "png", "-z", "64", "64"])
        .arg(icon_path.to_str()?)
        .arg("--out")
        .arg(temp_png.to_str()?)
        .output()
        .ok()?;

    if !output.status.success() {
        log::warn!(
            "sips 转换图标失败: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        return None;
    }

    let png_data = std::fs::read(&temp_png).ok()?;
    let _ = std::fs::remove_file(&temp_png);

    Some(base64::engine::general_purpose::STANDARD.encode(&png_data))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use tempfile::TempDir;

    /// 创建测试用 .app 目录结构
    fn create_test_app(dir: &TempDir, name: &str, display_name: &str) -> std::path::PathBuf {
        let app_path = dir.path().join(format!("{name}.app"));
        let contents = app_path.join("Contents");
        std::fs::create_dir_all(contents.join("Resources")).unwrap();

        let plist_content = format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDisplayName</key>
    <string>{display_name}</string>
    <key>CFBundleIdentifier</key>
    <string>com.test.{name}</string>
</dict>
</plist>"#
        );

        let mut file = std::fs::File::create(contents.join("Info.plist")).unwrap();
        file.write_all(plist_content.as_bytes()).unwrap();

        app_path
    }

    #[test]
    fn test_read_app_info() {
        let dir = TempDir::new().unwrap();
        let app_path = create_test_app(&dir, "TestApp", "测试应用");

        let info = AppScanner::read_app_info(&app_path).unwrap();
        assert_eq!(info.name, "测试应用");
        assert_eq!(info.bundle_id, Some("com.test.TestApp".to_string()));
        assert!(info.path.ends_with("TestApp.app"));
    }

    #[test]
    fn test_scan_directory() {
        let dir = TempDir::new().unwrap();
        create_test_app(&dir, "App1", "应用一");
        create_test_app(&dir, "App2", "应用二");

        let mut scanner = AppScanner::new();
        scanner.scan_directory(dir.path().to_str().unwrap());

        assert_eq!(scanner.get_apps().len(), 2);
    }

    #[test]
    fn test_dedup_by_path() {
        let dir = TempDir::new().unwrap();
        let app_path = create_test_app(&dir, "DupApp", "重复应用");

        let mut scanner = AppScanner::new();
        let info = AppScanner::read_app_info(&app_path).unwrap();
        scanner.apps.push(info.clone());
        scanner.apps.push(info);

        scanner.apps.dedup_by(|a, b| a.path == b.path);
        assert_eq!(scanner.get_apps().len(), 1);
    }

    #[test]
    fn test_register_apps_to_search_engine() {
        crate::storage::database::ensure_test_db();
        let dir = TempDir::new().unwrap();
        let app_path = create_test_app(&dir, "SearchApp", "搜索测试");

        let mut scanner = AppScanner::new();
        if let Some(info) = AppScanner::read_app_info(&app_path) {
            scanner.apps.push(info);
        }
        scanner.register_to_search_engine();

        let engine = crate::services::search_engine::get_search_engine();
        let engine = engine.read().unwrap();
        let results = engine.search("搜索测试");
        assert!(results.iter().any(|r| r.item_type == "app"));
    }
}
