// @author ixxxxoooo
//! 全局快捷键管理服务
//! 支持：唤起 Launcher（可自定义）+ 插件命令快捷键（可自定义）
//! 所有快捷键注册后全局生效，并持久化到数据库

use crate::error::AppResult;
use crate::models::PluginShortcut;
use crate::services::lock_util::LockRecover;
use crate::services::{plugin_manager, settings_service};
use crate::storage::database;
use global_hotkey::hotkey::HotKeyParseError as ShortcutParseError;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

/// 录制快捷键时挂起全局触发（避免重设时误触发）
static SHORTCUTS_SUSPENDED: AtomicBool = AtomicBool::new(false);

/// 前端 launcher UI 是否已完成首帧绘制（用于 show 前等待，消除白闪）
static LAUNCHER_UI_READY: AtomicBool = AtomicBool::new(false);

/// 重置 UI 就绪标记（导航前调用）
pub fn reset_launcher_ui_ready() {
    LAUNCHER_UI_READY.store(false, Ordering::Release);
}

/// 前端通知：当前路由 UI 已绘制就绪
pub fn mark_launcher_ui_ready() {
    LAUNCHER_UI_READY.store(true, Ordering::Release);
}

/// 阻塞等待前端 UI 就绪，超时后仍继续（兜底避免卡死）
pub fn wait_for_launcher_ui_ready(timeout_ms: u64) {
    let step = 16u64;
    let mut waited = 0u64;
    while waited < timeout_ms {
        if LAUNCHER_UI_READY.load(Ordering::Acquire) {
            return;
        }
        std::thread::sleep(Duration::from_millis(step));
        waited += step;
    }
}

/// 设置全局快捷键是否挂起
///
/// # 参数
/// - `suspended`: true 开始录制挂起；false 结束录制恢复
pub fn set_shortcuts_suspended(suspended: bool) {
    SHORTCUTS_SUSPENDED.store(suspended, Ordering::SeqCst);
    log::debug!("[shortcut] 全局快捷键挂起={suspended}");
}

/// 快捷键归属类型（用于冲突检测与触发行为）
#[derive(Debug, Clone, PartialEq)]
enum ShortcutOwner {
    /// 唤起/隐藏 Launcher 窗口
    LauncherToggle,
    /// 唤起窗口并打开插件
    OpenPlugin { plugin_id: String, command: String },
    /// 超级面板（选中文本后弹出匹配命令）
    SuperPanel,
}

/// 全局快捷键注册表
struct ShortcutRegistry {
    /// 规范化快捷键字符串 -> 归属
    owners: HashMap<String, ShortcutOwner>,
}

static REGISTRY: OnceLock<Mutex<ShortcutRegistry>> = OnceLock::new();

/// 获取全局快捷键注册表
fn registry() -> &'static Mutex<ShortcutRegistry> {
    REGISTRY.get_or_init(|| {
        Mutex::new(ShortcutRegistry {
            owners: HashMap::new(),
        })
    })
}

/// 解析并规范化快捷键字符串
///
/// # 参数
/// - `shortcut`: 原始快捷键，如 "Option+Space"
///
/// # 返回值
/// 规范化的快捷键字符串（如 "alt+Space"），无效则返回错误
pub fn normalize_shortcut(shortcut: &str) -> AppResult<String> {
    let parsed: Shortcut = shortcut.parse().map_err(|e| format!("快捷键无效：{e}"))?;
    Ok(parsed.into_string())
}

/// 获取当前唤起 Launcher 的快捷键
pub fn get_launcher_shortcut() -> String {
    settings_service::get_setting("shortcut").unwrap_or_else(|| "Option+Space".into())
}

/// 获取指定插件的自定义快捷键
pub fn get_plugin_shortcut(plugin_id: &str, command_name: &str) -> Option<String> {
    database::query_single(
        "SELECT shortcut FROM command_shortcuts WHERE plugin_id = ?1 AND command_name = ?2",
        &[&plugin_id, &command_name],
        |row| row.get::<_, String>(0),
    )
    .ok()
    .flatten()
}

/// 获取全部自定义插件快捷键
pub fn get_plugin_shortcuts() -> Vec<PluginShortcut> {
    database::query(
        "SELECT plugin_id, command_name, shortcut FROM command_shortcuts WHERE shortcut != ''",
        &[],
        |row| {
            Ok(PluginShortcut {
                plugin_id: row.get(0)?,
                command_name: row.get(1)?,
                shortcut: row.get(2)?,
            })
        },
    )
    .unwrap_or_default()
}

/// 保存自定义插件快捷键（空字符串表示清除）
fn save_plugin_shortcut(plugin_id: &str, command_name: &str, shortcut: &str) {
    if shortcut.is_empty() {
        let _ = database::execute(
            "DELETE FROM command_shortcuts WHERE plugin_id = ?1 AND command_name = ?2",
            &[&plugin_id, &command_name],
        );
    } else {
        let _ = database::execute(
            "INSERT OR REPLACE INTO command_shortcuts (plugin_id, command_name, shortcut, updated_at)
             VALUES (?1, ?2, ?3, CURRENT_TIMESTAMP)",
            &[&plugin_id, &command_name, &shortcut],
        );
    }
}

/// 公开的 mainHide 命令执行入口（供前端搜索结果直接调用）
///
/// # 参数
/// - `app`: Tauri 应用句柄
/// - `plugin_id`: 插件 ID
/// - `command`: 命令名
pub fn execute_main_hide(app: &AppHandle, plugin_id: &str, command: &str) {
    open_plugin(app, plugin_id, command);
}

/// 独立窗口再次按下快捷键时是否应该隐藏
///
/// 仅当窗口「可见 + 有焦点 + 未最小化」（用户正在使用它）时才隐藏；
/// 其余情况（被遮挡、失焦、最小化、已隐藏）都应唤醒到前台。
fn should_hide_standalone(visible: bool, focused: bool, minimized: bool) -> bool {
    visible && focused && !minimized
}

/// 判断是否为 AI Portal 的独立 Provider 命令
fn is_ai_portal_provider_command(plugin_id: &str, command: &str) -> bool {
    plugin_id == "ai-portal"
        && !command.is_empty()
        && matches!(
            command,
            "deepseek" | "chatgpt" | "claude" | "gemini" | "doubao" | "kimi" | "glm"
        )
}

/// 查找插件或命令对应的独立 WebviewWindow（若存在）
///
/// 1. AI Portal 各 Provider 独立窗口（如 fbrowser_ai_deepseek）
/// 2. 插件分离窗口（如 plugin-calc-pad 或 plugin-calc-pad-123456）
fn find_target_standalone_window(
    app: &AppHandle,
    plugin_id: &str,
    command: &str,
) -> Option<tauri::WebviewWindow> {
    // 1. AI Portal 的各模型独立官网窗口
    if is_ai_portal_provider_command(plugin_id, command) {
        let win_id = format!("fbrowser_ai_{command}");
        if let Some(win) = app.get_webview_window(&win_id) {
            return Some(win);
        }
    }

    // 2. 普通插件的分离窗口（plugin-{plugin_id} 或 plugin-{plugin_id}-*）
    let detach_prefix = format!("plugin-{plugin_id}");
    for (label, win) in app.webview_windows() {
        if label == detach_prefix || label.starts_with(&format!("{detach_prefix}-")) {
            return Some(win);
        }
    }

    None
}

/// 唤起窗口并跳转到插件（支持指定 command）
///
/// 为避免先看到主窗口再闪到插件，采用「先导航、后显示」策略：
/// 1. 先 emit 导航事件，让前端切换到插件路由
/// 2. 短暂延迟后再显示窗口，此时前端已渲染完插件视图
fn open_plugin(app: &AppHandle, plugin_id: &str, command: &str) {
    // 截图插件的直接执行命令 — 不打开 UI，直接执行截图
    if plugin_id == "screenshot" && matches!(command, "area" | "fullscreen" | "window") {
        let cmd = command.to_string();
        let app_clone = app.clone();
        std::thread::spawn(move || {
            let result = match cmd.as_str() {
                "area" => tauri::async_runtime::block_on(
                    crate::commands::screenshot::capture_area(app_clone.clone(), None, Some(true)),
                ),
                "fullscreen" => {
                    tauri::async_runtime::block_on(crate::commands::screenshot::capture_fullscreen(
                        app_clone.clone(),
                        None,
                        Some(true),
                    ))
                }
                "window" => {
                    tauri::async_runtime::block_on(crate::commands::screenshot::capture_window(
                        app_clone.clone(),
                        None,
                        Some(true),
                    ))
                }
                _ => return,
            };
            if let Err(e) = result {
                log::error!("[screenshot] 快捷键截图失败: {e}");
            }
        });
        return;
    }

    // 网页快开：搜索/直达 — 不弹窗，读剪贴板关键字直接打开浏览器
    if plugin_id == "web-launcher" && crate::services::web_quick::is_run_command(command) {
        let feature_id = command.to_string();
        std::thread::spawn(move || {
            if let Err(e) = crate::services::web_quick::run(&feature_id, None) {
                log::warn!("[web-quick] 快捷键执行失败: {e}");
            }
        });
        return;
    }

    // 主题切换：深色 ↔ 浅色，无内部页面
    if plugin_id == "theme-switch" {
        let cmd = if command.is_empty() || command == "toggle" || command == "theme-switch" {
            "toggle"
        } else {
            command
        };
        if matches!(cmd, "toggle" | "dark" | "light") {
            let mode = cmd.to_string();
            std::thread::spawn(move || {
                let result = if mode == "toggle" {
                    crate::services::theme_switch::toggle_appearance().map(|_| ())
                } else {
                    crate::services::theme_switch::set_appearance(&mode)
                };
                if let Err(e) = result {
                    log::error!("[theme-switch] {e}");
                }
            });
            return;
        }
    }

    // 系统控制：锁屏 / 睡眠 / 关机等，无内部页面（open 走管理 UI）
    if plugin_id == "system-control" {
        let cmd = command.trim();
        if !cmd.is_empty()
            && cmd != "open"
            && cmd != "system-control"
            && crate::services::system_actions::normalize_command(cmd).is_some()
        {
            let cmd = cmd.to_string();
            let app_clone = app.clone();
            std::thread::spawn(move || {
                let title = if crate::services::system_actions::prefer_chinese_locale() {
                    "系统控制"
                } else {
                    "System Control"
                };
                match crate::services::system_actions::run(&cmd) {
                    Ok(Some(body)) => {
                        log::info!("[system-control] {cmd}: {body}");
                        if let Err(e) =
                            crate::commands::system::show_notification(title.into(), body)
                        {
                            log::warn!("[system-control] 发送成功通知失败: {e}");
                        }
                    }
                    Ok(None) => {
                        log::info!("[system-control] 用户取消: {cmd}");
                    }
                    Err(e) => {
                        log::error!("[system-control] {e}");
                        if let Err(ne) =
                            crate::commands::system::show_notification(title.into(), e.to_string())
                        {
                            log::warn!("[system-control] 发送失败通知失败: {ne}");
                        }
                        // 失败时重新显示主窗，避免静默失败
                        crate::app::window::show_window(&app_clone);
                    }
                }
            });
            return;
        }
    }

    let active = plugin_manager::is_plugin_active(plugin_id);
    if !active {
        log::warn!("[shortcut] 插件未启用或未安装，快捷键无效: {plugin_id}");
        let _ = crate::commands::system::show_notification(
            "Fasty".into(),
            format!("插件「{plugin_id}」未启用，快捷键无法打开"),
        );
        crate::app::window::show_window(app);
        return;
    }

    // 1. 优先检查是否有针对该插件/命令的独立窗口（如 DeepSeek 官网窗口或分离窗口）
    if let Some(standalone_win) = find_target_standalone_window(app, plugin_id, command) {
        let visible = standalone_win.is_visible().unwrap_or(false);
        let focused = standalone_win.is_focused().unwrap_or(false);
        let minimized = standalone_win.is_minimized().unwrap_or(false);
        if should_hide_standalone(visible, focused, minimized) {
            // 独立窗口已显示且正处于前台（拥有焦点）：按快捷键将其隐藏（Toggle 关闭效果）
            let _ = standalone_win.hide();
            return;
        }
        // 窗口隐藏、最小化，或虽可见却被其他应用/窗口遮挡（无焦点）：
        // 一律直接唤醒到前台，避免「第一次按下反而被隐藏、第二次才出现」
        if minimized {
            let _ = standalone_win.unminimize();
        }
        let _ = standalone_win.show();
        let _ = standalone_win.set_focus();
        if let Some(launcher) = app.get_webview_window("launcher") {
            if launcher.is_visible().unwrap_or(false) {
                let _ = launcher.hide();
            }
        }
        return;
    }

    // 带 command 的导航事件
    let nav = if command.is_empty() || command == "capture" || command == plugin_id {
        format!("plugin:{plugin_id}")
    } else {
        format!("plugin:{plugin_id}:{command}")
    };

    // 2. 若属于 AI Portal 的独立 Provider 命令但窗口尚未创建：
    //    通知前端在后台创建该 Provider 独立窗口，不唤出主窗口，避免白屏/黑屏闪烁
    if is_ai_portal_provider_command(plugin_id, command) {
        let _ = app.emit_to("launcher", "navigate", nav);
        return;
    }

    // 3. 普通内置主窗口插件：
    //    主窗口已可见时，交给前端做「再按一次关闭」切换
    if let Some(window) = app.get_webview_window("launcher") {
        if window.is_visible().unwrap_or(false) {
            let _ = app.emit_to("launcher", "toggle-plugin", nav);
            return;
        }
    }

    // 先重置就绪标记，再导航，再等待前端放行
    // App.vue 收到 navigate 后会立即 notify；同页再唤醒也能放行（不依赖 PluginView remount）
    reset_launcher_ui_ready();
    let _ = app.emit_to("launcher", "navigate", nav);
    let app_clone = app.clone();
    std::thread::spawn(move || {
        // 主窗口已改为实色打底，无需久等；最长 80ms 兜底，收到就绪信号则立即 show
        wait_for_launcher_ui_ready(80);
        crate::app::window::show_window(&app_clone);
    });
}

/// 注册全局快捷键（内部：冲突检测 + 注册 + 记录）
///
/// # 参数
/// - `app`: Tauri 应用句柄
/// - `shortcut`: 原始快捷键字符串
/// - `owner`: 快捷键归属
///
/// # 返回值
/// 规范化后的快捷键，注册失败返回错误信息
fn register_shortcut(app: &AppHandle, shortcut: &str, owner: ShortcutOwner) -> AppResult<String> {
    let canonical = normalize_shortcut(shortcut)?;

    // 冲突检测：同一快捷键已被其他操作占用时报错
    {
        let reg = registry().lock_or_recover();
        if let Some(existing) = reg.owners.get(&canonical) {
            if existing != &owner {
                return Err(format!("快捷键 {shortcut} 已被其他操作使用").into());
            }
        }
    }

    // 已注册（同一归属）时先卸载再注册，避免重复注册报错
    let is_registered = {
        let reg = registry().lock_or_recover();
        reg.owners.contains_key(&canonical)
    };
    if is_registered {
        let _ = app.global_shortcut().unregister(canonical.as_str());
    }

    let parsed: Shortcut = canonical
        .parse()
        .map_err(|e: ShortcutParseError| e.to_string())?;
    let handler_owner = owner.clone();
    app.global_shortcut()
        .on_shortcut(parsed, move |app, _shortcut, event| {
            if event.state != ShortcutState::Pressed {
                return;
            }
            // 录制快捷键期间不执行任何全局动作
            if SHORTCUTS_SUSPENDED.load(Ordering::SeqCst) {
                return;
            }
            match &handler_owner {
                ShortcutOwner::LauncherToggle => crate::app::window::toggle_window(app),
                ShortcutOwner::OpenPlugin { plugin_id, command } => {
                    open_plugin(app, plugin_id, command)
                }
                ShortcutOwner::SuperPanel => {
                    trigger_super_panel(app);
                }
            }
        })
        .map_err(|e| format!("注册全局快捷键失败：{e}"))?;

    registry()
        .lock_or_recover()
        .owners
        .insert(canonical.clone(), owner);
    Ok(canonical)
}

/// 卸载全局快捷键并清理注册表
fn unregister_shortcut(app: &AppHandle, shortcut: &str) {
    if let Ok(canonical) = normalize_shortcut(shortcut) {
        let _ = app.global_shortcut().unregister(canonical.as_str());
        registry().lock_or_recover().owners.remove(&canonical);
    }
}

/// 初始化全部全局快捷键（应用启动时调用）
///
/// # 参数
/// - `app`: Tauri 应用句柄
pub fn init_global_shortcuts(app: &AppHandle) {
    let launcher = get_launcher_shortcut();
    match register_shortcut(app, &launcher, ShortcutOwner::LauncherToggle) {
        Ok(canonical) => log::info!("已注册唤起快捷键: {canonical}"),
        Err(e) => log::error!("注册唤起快捷键失败 {launcher}: {e}"),
    }

    // 注册超级面板快捷键
    let super_panel = get_super_panel_shortcut();
    if !super_panel.is_empty() && is_super_panel_enabled() {
        match register_shortcut(app, &super_panel, ShortcutOwner::SuperPanel) {
            Ok(canonical) => log::info!("已注册超级面板快捷键: {canonical}"),
            Err(e) => log::error!("注册超级面板快捷键失败 {super_panel}: {e}"),
        }
    }

    for item in get_plugin_shortcuts() {
        if item.shortcut.is_empty() {
            continue;
        }
        let owner = ShortcutOwner::OpenPlugin {
            plugin_id: item.plugin_id.clone(),
            command: item.command_name.clone(),
        };
        match register_shortcut(app, &item.shortcut, owner) {
            Ok(canonical) => log::info!(
                "已注册插件快捷键 {}:{} → {canonical}",
                item.plugin_id,
                item.command_name
            ),
            Err(e) => log::error!(
                "注册插件快捷键失败 {}:{}: {e}",
                item.plugin_id,
                item.command_name
            ),
        }
    }
}

/// 更新唤起 Launcher 的全局快捷键
///
/// # 参数
/// - `app`: Tauri 应用句柄
/// - `shortcut`: 新快捷键，如 "Option+Space"
///
/// # 返回值
/// 规范化后的快捷键
pub fn set_launcher_shortcut(app: &AppHandle, shortcut: &str) -> AppResult<String> {
    let canonical = normalize_shortcut(shortcut)?;

    // 不允许与插件快捷键冲突
    {
        let reg = registry().lock_or_recover();
        if let Some(existing) = reg.owners.get(&canonical) {
            if existing != &ShortcutOwner::LauncherToggle {
                return Err(format!("快捷键 {shortcut} 已被插件快捷键占用").into());
            }
        }
    }

    // 卸载旧的唤起快捷键
    let old = get_launcher_shortcut();
    if normalize_shortcut(&old).ok().as_ref() != Some(&canonical) {
        unregister_shortcut(app, &old);
    }

    let canonical = register_shortcut(app, shortcut, ShortcutOwner::LauncherToggle)?;
    settings_service::set_setting("shortcut", &canonical);
    Ok(canonical)
}

/// 更新指定插件命令的全局快捷键（空字符串表示清除）
///
/// # 参数
/// - `app`: Tauri 应用句柄
/// - `plugin_id`: 插件 ID
/// - `command_name`: 命令名称
/// - `shortcut`: 新快捷键，空字符串清除
///
/// # 返回值
/// 规范化后的快捷键（清除时为空字符串）
pub fn set_plugin_shortcut(
    app: &AppHandle,
    plugin_id: &str,
    command_name: &str,
    shortcut: &str,
) -> AppResult<String> {
    let owner = ShortcutOwner::OpenPlugin {
        plugin_id: plugin_id.into(),
        command: command_name.into(),
    };

    // 预检冲突：新快捷键已被其它操作占用时直接报错，避免误删旧快捷键
    if !shortcut.trim().is_empty() {
        let canonical = normalize_shortcut(shortcut)?;
        let reg = registry().lock_or_recover();
        if let Some(existing) = reg.owners.get(&canonical) {
            if existing != &owner {
                return Err(format!("快捷键 {shortcut} 已被其他操作使用").into());
            }
        }
    }

    // 卸载旧的自定义快捷键（若存在）
    if let Some(old) = get_plugin_shortcut(plugin_id, command_name) {
        unregister_shortcut(app, &old);
    }

    let canonical = if shortcut.trim().is_empty() {
        String::new()
    } else {
        register_shortcut(app, shortcut, owner)?
    };

    save_plugin_shortcut(plugin_id, command_name, &canonical);
    Ok(canonical)
}

/// 获取超级面板的全局快捷键
pub fn get_super_panel_shortcut() -> String {
    settings_service::get_setting("super_panel_shortcut").unwrap_or_else(|| "Option+C".into())
}

/// 更新超级面板的全局快捷键
///
/// # 参数
/// - `app`: Tauri 应用句柄
/// - `shortcut`: 新快捷键，空字符串表示禁用
///
/// # 返回值
/// 规范化后的快捷键
pub fn set_super_panel_shortcut(app: &AppHandle, shortcut: &str) -> AppResult<String> {
    // 卸载旧快捷键
    let old = get_super_panel_shortcut();
    if !old.is_empty() {
        unregister_shortcut(app, &old);
    }

    if shortcut.trim().is_empty() {
        settings_service::set_setting("super_panel_shortcut", "");
        return Ok(String::new());
    }

    if !is_super_panel_enabled() {
        // 总开关关闭时只校验并保存，不占用系统按键
        let canonical = normalize_shortcut(shortcut)?;
        settings_service::set_setting("super_panel_shortcut", &canonical);
        return Ok(canonical);
    }
    let canonical = register_shortcut(app, shortcut, ShortcutOwner::SuperPanel)?;
    settings_service::set_setting("super_panel_shortcut", &canonical);
    Ok(canonical)
}

mod super_panel;
pub use super_panel::*;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_shortcut() {
        assert_eq!(
            normalize_shortcut("Option+Space").ok(),
            Some("alt+Space".into())
        );
        assert_eq!(
            normalize_shortcut("Command+Shift+K").ok(),
            Some("shift+super+KeyK".into())
        );
        assert!(normalize_shortcut("K").is_ok());
        assert!(normalize_shortcut("invalid+key+name").is_err());
    }

    #[test]
    fn test_save_and_load_plugin_shortcut() {
        crate::storage::database::ensure_test_db();
        save_plugin_shortcut("json-formatter", "format", "Command+Shift+J");
        let loaded = get_plugin_shortcut("json-formatter", "format");
        assert_eq!(loaded.as_deref(), Some("Command+Shift+J"));

        let list = get_plugin_shortcuts();
        assert!(list.iter().any(|s| s.plugin_id == "json-formatter"));

        save_plugin_shortcut("json-formatter", "format", "");
        assert!(get_plugin_shortcut("json-formatter", "format").is_none());
    }

    #[test]
    fn test_launcher_shortcut_default() {
        crate::storage::database::ensure_test_db();
        let value = get_launcher_shortcut();
        assert!(!value.is_empty());
    }

    #[test]
    fn test_should_hide_standalone() {
        // 前台使用中 → 隐藏
        assert!(should_hide_standalone(true, true, false));
        // 可见但失焦（被遮挡 / 其他应用在前台）→ 唤醒而非隐藏
        assert!(!should_hide_standalone(true, false, false));
        // 最小化 / 已隐藏 → 唤醒
        assert!(!should_hide_standalone(true, true, true));
        assert!(!should_hide_standalone(false, false, false));
    }

    #[test]
    fn test_is_ai_portal_provider_command() {
        assert!(is_ai_portal_provider_command("ai-portal", "deepseek"));
        assert!(is_ai_portal_provider_command("ai-portal", "chatgpt"));
        assert!(is_ai_portal_provider_command("ai-portal", "gemini"));
        assert!(is_ai_portal_provider_command("ai-portal", "doubao"));
        assert!(is_ai_portal_provider_command("ai-portal", "kimi"));
        assert!(is_ai_portal_provider_command("ai-portal", "glm"));
        assert!(is_ai_portal_provider_command("ai-portal", "claude"));
        assert!(!is_ai_portal_provider_command("ai-portal", "settings"));
        assert!(!is_ai_portal_provider_command("ai-portal", ""));
        assert!(!is_ai_portal_provider_command("calc-pad", "deepseek"));
    }
}
