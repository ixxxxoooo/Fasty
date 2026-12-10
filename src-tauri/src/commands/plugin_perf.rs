// @author ixxxxoooo
//! 插件性能监控 — 聚合应用窗口、进程树、插件清单与后台任务快照

use crate::commands::sysmon::{self, ProcessInfo};
use crate::error::AppResult;
use crate::models::{BackgroundTaskInfo, PluginInfo};
use crate::services::plugin_manager::get_plugin_manager;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::time::{SystemTime, UNIX_EPOCH};
use sysinfo::{Pid, ProcessesToUpdate, System};
use tauri::Manager;

#[cfg(target_os = "macos")]
use std::ffi::{c_char, c_int, c_void, CString};
#[cfg(target_os = "macos")]
use std::sync::OnceLock;

/// 应用内窗口信息
#[derive(Debug, Clone, Serialize)]
pub struct AppWindowInfo {
    /// 窗口 label
    pub label: String,
    /// 窗口标题
    pub title: String,
    /// 友好显示名（如 DeepSeek / ChatGPT / Fasty Browser）
    pub display_name: String,
    /// 是否可见
    pub visible: bool,
    /// 是否聚焦
    pub focused: bool,
    /// 逻辑宽度
    pub width: f64,
    /// 逻辑高度
    pub height: f64,
    /// 窗口类型：launcher / detach / browser / oauth / popup / super-panel / other
    pub kind: String,
    /// 关联插件 ID（若可解析）
    pub plugin_id: Option<String>,
    /// 是否置顶
    pub always_on_top: bool,
    /// 当前 URL（Fasty Browser 窗口）
    pub url: Option<String>,
    /// 是否允许从监控面板强制关闭
    pub closable: bool,
}

/// 单个插件的运行态汇总
#[derive(Debug, Clone, Serialize)]
pub struct PluginRuntimeRow {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub version: String,
    pub category: String,
    pub enabled: bool,
    pub installed: bool,
    pub is_builtin: bool,
    /// 功能命令数量
    pub feature_count: usize,
    /// 权限数量
    pub permission_count: usize,
    /// 打开的分离窗口数
    pub detach_window_count: usize,
    /// 相关浏览器窗口数
    pub browser_window_count: usize,
    /// 后台任务数
    pub background_task_count: usize,
    /// 正在跑的后台任务数
    pub background_running_count: usize,
    /// 运行态：disabled / idle / active / background
    pub runtime_status: String,
}

/// 主机摘要（应用视角）
#[derive(Debug, Clone, Serialize)]
pub struct HostPerfSummary {
    pub system_cpu: f32,
    pub system_memory_used: u64,
    pub system_memory_total: u64,
    pub system_memory_percent: f32,
    pub fasty_cpu: f32,
    pub fasty_memory: u64,
    pub fasty_process_count: usize,
    pub window_count: usize,
    pub visible_window_count: usize,
    pub browser_count: usize,
    pub plugin_total: usize,
    pub plugin_enabled: usize,
    pub plugin_active: usize,
}

/// 完整性能快照
#[derive(Debug, Clone, Serialize)]
pub struct PluginPerfSnapshot {
    /// Unix 毫秒时间戳
    pub collected_at: u64,
    pub host: HostPerfSummary,
    pub plugins: Vec<PluginRuntimeRow>,
    pub windows: Vec<AppWindowInfo>,
    pub fasty_processes: Vec<ProcessInfo>,
    pub background_tasks: Vec<BackgroundTaskInfo>,
}

/// 根据窗口 label 推断类型与插件 ID
fn classify_window(label: &str) -> (String, Option<String>) {
    if label == "launcher" {
        return ("launcher".into(), None);
    }
    if label == "super-panel" || label.starts_with("super-panel") {
        return ("super-panel".into(), None);
    }
    if label.starts_with("fbrowser_oauth_") {
        return ("oauth".into(), None);
    }
    if label.starts_with("fbrowser_popup_") {
        return ("popup".into(), None);
    }
    if label.starts_with("fbrowser_") || label.starts_with("browser_") {
        let plugin_id = if label.contains("_ai_")
            || label.contains("deepseek")
            || label.contains("chatgpt")
            || label.contains("claude")
            || label.contains("gemini")
            || label.contains("doubao")
            || label.contains("kimi")
            || label.contains("glm")
        {
            Some("ai-portal".to_string())
        } else {
            None
        };
        return ("browser".into(), plugin_id);
    }
    if let Some(rest) = label.strip_prefix("plugin-") {
        let parts: Vec<&str> = rest.split('-').collect();
        if parts.len() >= 2
            && parts
                .last()
                .map(|s| s.chars().all(|c| c.is_ascii_digit()))
                .unwrap_or(false)
        {
            let id = parts[..parts.len() - 1].join("-");
            return ("detach".into(), Some(id));
        }
        return ("detach".into(), Some(rest.to_string()));
    }
    if label.starts_with("screenshot") || label.contains("editor") {
        return ("screenshot".into(), Some("screenshot".into()));
    }
    ("other".into(), None)
}

/// 生成友好显示名
fn window_display_name(label: &str, title: &str, kind: &str) -> String {
    let known = [
        ("fbrowser_ai_deepseek", "DeepSeek"),
        ("fbrowser_ai_chatgpt", "ChatGPT"),
        ("fbrowser_ai_claude", "Claude"),
        ("fbrowser_ai_gemini", "Gemini"),
        ("fbrowser_ai_doubao", "豆包"),
        ("fbrowser_ai_kimi", "Kimi"),
        ("fbrowser_ai_glm", "GLM"),
    ];
    for (id, name) in known {
        if label == id || label.starts_with(&format!("{id}_")) {
            return name.to_string();
        }
    }
    if !title.trim().is_empty() && title != "Fasty Browser" && !title.eq_ignore_ascii_case("fasty")
    {
        return title.to_string();
    }
    match kind {
        "launcher" => "Fasty Launcher".into(),
        "browser" => "Fasty Browser".into(),
        "oauth" => "OAuth".into(),
        "popup" => "Popup".into(),
        "super-panel" => "Super Panel".into(),
        "screenshot" => "Screenshot".into(),
        "detach" => title.to_string(),
        _ => {
            if title.trim().is_empty() {
                label.to_string()
            } else {
                title.to_string()
            }
        }
    }
}

/// 是否允许从监控面板关闭
fn is_window_closable(label: &str, kind: &str) -> bool {
    if label == "launcher" {
        return false;
    }
    matches!(
        kind,
        "browser" | "oauth" | "popup" | "detach" | "screenshot" | "other"
    )
}

/// 收集应用窗口列表
fn collect_windows(app: &tauri::AppHandle) -> Vec<AppWindowInfo> {
    let mut windows = Vec::new();
    for (label, win) in app.webview_windows() {
        let (kind, plugin_id) = classify_window(&label);
        let title = win.title().unwrap_or_default();
        let visible = win.is_visible().unwrap_or(false);
        let focused = win.is_focused().unwrap_or(false);
        let always_on_top = win.is_always_on_top().unwrap_or(false);
        let (width, height) = match win.inner_size() {
            Ok(size) => {
                let scale = win.scale_factor().unwrap_or(1.0) as f64;
                if scale > 0.0 {
                    (size.width as f64 / scale, size.height as f64 / scale)
                } else {
                    (size.width as f64, size.height as f64)
                }
            }
            Err(_) => (0.0, 0.0),
        };
        let url = crate::commands::browser::lookup_browser_url(&label);
        let display_name = window_display_name(&label, &title, &kind);
        let closable = is_window_closable(&label, &kind);
        windows.push(AppWindowInfo {
            label,
            title,
            display_name,
            visible,
            focused,
            width: width.round(),
            height: height.round(),
            kind,
            plugin_id,
            always_on_top,
            url,
            closable,
        });
    }
    windows.sort_by(|a, b| a.kind.cmp(&b.kind).then(a.label.cmp(&b.label)));
    windows
}

#[cfg(target_os = "macos")]
extern "C" {
    /// 解析动态库符号（macOS libSystem 提供）
    fn dlsym(handle: *mut c_void, symbol: *const c_char) -> *mut c_void;
}

/// RTLD_DEFAULT：在所有已加载镜像中查找符号
#[cfg(target_os = "macos")]
const RTLD_DEFAULT: *mut c_void = -2isize as *mut c_void;

/// 查询进程的「责任进程」PID（macOS 私有 API）
///
/// WebKit 的 WebContent / Networking / GPU 辅助进程由 launchd 直接托管（ppid = 1），
/// 名称与可执行路径均不含 "fasty"，既不是 Fasty 的子进程，也无法按名称匹配归因。
/// 责任进程 API 会把这些辅助进程指回真正创建 WebView 的宿主 App，
/// 从而可将其准确划入 Fasty 进程树，让性能监控真实反映多个窗口（如 GPT / DeepSeek）的内存与 CPU 增量。
///
/// 该符号未导出到 SDK stub，无法静态链接，故在运行时通过 `dlsym` 解析；不可用时返回 None 优雅降级。
#[cfg(target_os = "macos")]
fn responsible_pid(pid: u32) -> Option<u32> {
    type ResponsibleFn = unsafe extern "C" fn(c_int) -> c_int;
    static RESOLVED: OnceLock<Option<ResponsibleFn>> = OnceLock::new();

    let func = match *RESOLVED.get_or_init(|| {
        let name = CString::new("responsibility_get_pid_responsible_for_pid").ok()?;
        let sym = unsafe { dlsym(RTLD_DEFAULT, name.as_ptr()) };
        if sym.is_null() {
            log::warn!("[plugin_perf] responsibility API 不可用，WebKit 辅助进程将无法归因");
            None
        } else {
            Some(unsafe { std::mem::transmute::<*mut c_void, ResponsibleFn>(sym) })
        }
    }) {
        Some(f) => f,
        None => return None,
    };

    let responsible = unsafe { func(pid as c_int) };
    (responsible > 0).then_some(responsible as u32)
}

/// 非 macOS 平台：无责任进程 API，始终返回 None
#[cfg(not(target_os = "macos"))]
fn responsible_pid(_pid: u32) -> Option<u32> {
    None
}

/// 收集 Fasty 相关进程（主进程 + 子进程 + 名称匹配 + 责任进程归因的 WebKit 辅助进程）
fn collect_fasty_processes() -> Vec<ProcessInfo> {
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    std::thread::sleep(std::time::Duration::from_millis(120));
    sys.refresh_processes(ProcessesToUpdate::All, true);

    let current = Pid::from_u32(std::process::id());
    let mut keep: HashSet<Pid> = HashSet::new();
    keep.insert(current);

    for _ in 0..6 {
        let mut added = false;
        for (pid, proc_) in sys.processes() {
            if let Some(parent) = proc_.parent() {
                if keep.contains(&parent) && keep.insert(*pid) {
                    added = true;
                }
            }
        }
        if !added {
            break;
        }
    }

    for (pid, proc_) in sys.processes() {
        let name = proc_.name().to_string_lossy().to_lowercase();
        let exe = proc_
            .exe()
            .map(|p| p.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if name.contains("fasty") || exe.contains("fasty") {
            keep.insert(*pid);
        }
        // WebKit 辅助进程由 launchd 托管，需按「责任进程」归因到 Fasty 主进程
        if *pid != current {
            if let Some(owner) = responsible_pid(pid.as_u32()) {
                if owner == current.as_u32() {
                    keep.insert(*pid);
                }
            }
        }
    }

    let mut list: Vec<ProcessInfo> = keep
        .iter()
        .filter_map(|pid| {
            let p = sys.process(*pid)?;
            Some(ProcessInfo {
                pid: pid.as_u32(),
                name: p.name().to_string_lossy().into_owned(),
                cpu_usage: p.cpu_usage(),
                memory: p.memory(),
                status: format!("{:?}", p.status()),
                exe: p
                    .exe()
                    .map(|path| path.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                run_time: p.run_time(),
                user: String::new(),
            })
        })
        .collect();

    list.sort_by(|a, b| {
        b.cpu_usage
            .partial_cmp(&a.cpu_usage)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(b.memory.cmp(&a.memory))
    });
    list
}

/// 构建插件运行态行
fn build_plugin_rows(
    plugins: &[PluginInfo],
    windows: &[AppWindowInfo],
    tasks: &[BackgroundTaskInfo],
) -> Vec<PluginRuntimeRow> {
    let mut detach_map: HashMap<String, usize> = HashMap::new();
    let mut browser_map: HashMap<String, usize> = HashMap::new();
    for w in windows {
        if let Some(pid) = &w.plugin_id {
            if w.kind == "detach" || w.kind == "plugin" || w.kind == "screenshot" {
                *detach_map.entry(pid.clone()).or_default() += 1;
            }
            if w.kind == "browser" || w.kind == "oauth" || w.kind == "popup" {
                *browser_map.entry(pid.clone()).or_default() += 1;
            }
        }
    }

    let mut task_total: HashMap<String, usize> = HashMap::new();
    let mut task_running: HashMap<String, usize> = HashMap::new();
    for t in tasks {
        *task_total.entry(t.plugin_id.clone()).or_default() += 1;
        if t.running {
            *task_running.entry(t.plugin_id.clone()).or_default() += 1;
        }
    }

    let mut rows: Vec<PluginRuntimeRow> = plugins
        .iter()
        .map(|p| {
            let id = p.manifest.id.clone();
            let detach = *detach_map.get(&id).unwrap_or(&0);
            let br = *browser_map.get(&id).unwrap_or(&0);
            let bg_total = *task_total.get(&id).unwrap_or(&0);
            let bg_run = *task_running.get(&id).unwrap_or(&0);
            let runtime_status = if !p.enabled {
                "disabled".to_string()
            } else if detach + br > 0 {
                "active".to_string()
            } else if bg_run > 0 {
                "background".to_string()
            } else {
                "idle".to_string()
            };
            PluginRuntimeRow {
                id,
                name: p.manifest.name.clone(),
                icon: p.manifest.icon.clone(),
                version: p.manifest.version.clone(),
                category: p
                    .manifest
                    .category
                    .clone()
                    .unwrap_or_else(|| "utility".into()),
                enabled: p.enabled,
                installed: p.installed,
                is_builtin: p.builtin,
                feature_count: p.manifest.features.len(),
                permission_count: p.manifest.permissions.len(),
                detach_window_count: detach,
                browser_window_count: br,
                background_task_count: bg_total,
                background_running_count: bg_run,
                runtime_status,
            }
        })
        .collect();

    let rank = |s: &str| match s {
        "active" => 0,
        "background" => 1,
        "idle" => 2,
        _ => 3,
    };
    rows.sort_by(|a, b| {
        rank(&a.runtime_status)
            .cmp(&rank(&b.runtime_status))
            .then(a.name.cmp(&b.name))
    });
    rows
}

/// 获取插件性能监控快照（一次拉齐窗口/进程/插件/后台任务）
#[tauri::command]
pub async fn get_plugin_perf_snapshot(app: tauri::AppHandle) -> AppResult<PluginPerfSnapshot> {
    let windows = collect_windows(&app);

    let fasty_processes = tauri::async_runtime::spawn_blocking(collect_fasty_processes)
        .await
        .map_err(|e| format!("采集进程失败: {e}"))?;

    let sys_info = sysmon::get_system_info().await;

    let plugins = {
        let mgr = get_plugin_manager();
        let mgr = mgr.lock().map_err(|e| e.to_string())?;
        mgr.get_plugin_list()
    };

    let background_tasks = {
        let mgr = crate::services::background_worker::get_worker_manager();
        let mgr = mgr.lock().map_err(|e| e.to_string())?;
        mgr.list_tasks()
    };

    let plugin_rows = build_plugin_rows(&plugins, &windows, &background_tasks);
    let plugin_enabled = plugin_rows.iter().filter(|p| p.enabled).count();
    let plugin_active = plugin_rows
        .iter()
        .filter(|p| p.runtime_status == "active" || p.runtime_status == "background")
        .count();

    let fasty_cpu: f32 = fasty_processes.iter().map(|p| p.cpu_usage).sum();
    let fasty_memory: u64 = fasty_processes.iter().map(|p| p.memory).sum();
    let browser_count = windows
        .iter()
        .filter(|w| matches!(w.kind.as_str(), "browser" | "oauth" | "popup"))
        .count();
    let visible_window_count = windows.iter().filter(|w| w.visible).count();

    let collected_at = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    Ok(PluginPerfSnapshot {
        collected_at,
        host: HostPerfSummary {
            system_cpu: sys_info.cpu.usage,
            system_memory_used: sys_info.memory.used,
            system_memory_total: sys_info.memory.total,
            system_memory_percent: sys_info.memory.usage_percent,
            fasty_cpu,
            fasty_memory,
            fasty_process_count: fasty_processes.len(),
            window_count: windows.len(),
            visible_window_count,
            browser_count,
            plugin_total: plugin_rows.len(),
            plugin_enabled,
            plugin_active,
        },
        plugins: plugin_rows,
        windows,
        fasty_processes,
        background_tasks,
    })
}

/// 仅列出应用窗口（轻量）
#[tauri::command]
pub fn list_app_windows(app: tauri::AppHandle) -> Vec<AppWindowInfo> {
    collect_windows(&app)
}

/// 从性能监控强制关闭指定窗口（launcher 除外；Fasty Browser 会清理注册表）
#[tauri::command]
pub fn close_app_window(label: String, app: tauri::AppHandle) -> AppResult<()> {
    let label = label.trim().to_string();
    if label.is_empty() {
        return Err("窗口 label 不能为空".into());
    }
    if label == "launcher" {
        return Err("不能关闭主启动器窗口".into());
    }

    let (kind, _) = classify_window(&label);
    if !is_window_closable(&label, &kind) {
        return Err(format!("窗口不可关闭: {label}").into());
    }

    // Fasty Browser / OAuth / Popup：走统一销毁，避免 hide_on_close 只藏不关
    if label.starts_with("fbrowser_") || label.starts_with("browser_") {
        log::info!("[plugin_perf] 强制关闭 Fasty Browser 窗口: {label}");
        return crate::commands::browser::destroy_browser_window(&label, &app);
    }

    if let Some(window) = app.get_webview_window(&label) {
        log::info!("[plugin_perf] 强制关闭窗口: {label} (kind={kind})");
        window.destroy().map_err(|e| format!("关闭窗口失败: {e}"))?;
        Ok(())
    } else {
        Err(format!("窗口不存在: {label}").into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 责任进程 API 应能解析成功，并为当前进程返回有效 PID
    #[test]
    #[cfg(target_os = "macos")]
    fn responsible_pid_resolves_for_current_process() {
        let owner = responsible_pid(std::process::id());
        assert!(owner.is_some(), "责任进程 API 应能为当前进程返回有效 PID");
        assert!(owner.unwrap() > 0);
    }

    /// 窗口分类保持稳定，避免改动影响插件归因
    #[test]
    fn classify_window_recognizes_browser_and_launcher() {
        let (kind, plugin) = classify_window("fbrowser_ai_chatgpt");
        assert_eq!(kind, "browser");
        assert_eq!(plugin.as_deref(), Some("ai-portal"));

        let (kind, plugin) = classify_window("launcher");
        assert_eq!(kind, "launcher");
        assert!(plugin.is_none());
    }
}
