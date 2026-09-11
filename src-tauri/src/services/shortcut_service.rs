// @author ixxxxoooo
//! 全局快捷键管理服务
//! 支持：唤起 Launcher（可自定义）+ 插件命令快捷键（可自定义）
//! 所有快捷键注册后全局生效，并持久化到数据库

use crate::models::PluginShortcut;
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

/// 当前是否处于挂起状态
pub fn is_shortcuts_suspended() -> bool {
    SHORTCUTS_SUSPENDED.load(Ordering::SeqCst)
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
    REGISTRY.get_or_init(|| Mutex::new(ShortcutRegistry { owners: HashMap::new() }))
}

/// 解析并规范化快捷键字符串
///
/// # 参数
/// - `shortcut`: 原始快捷键，如 "Option+Space"
///
/// # 返回值
/// 规范化的快捷键字符串（如 "alt+Space"），无效则返回错误
pub fn normalize_shortcut(shortcut: &str) -> Result<String, String> {
    let parsed: Shortcut = shortcut
        .parse()
        .map_err(|e| format!("快捷键无效：{e}"))?;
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

/// 判断是否为 AI Portal 的独立 Provider 命令
fn is_ai_portal_provider_command(plugin_id: &str, command: &str) -> bool {
    plugin_id == "ai-portal"
        && !command.is_empty()
        && matches!(
            command,
            "deepseek" | "chatgpt" | "gemini" | "doubao" | "kimi" | "glm"
        )
}

/// 查找插件或命令对应的独立 WebviewWindow（若存在）
///
/// 1. AI Portal 各 Provider 独立窗口（如 ubrowser_ai_deepseek）
/// 2. 插件分离窗口（如 plugin-calc-pad 或 plugin-calc-pad-123456）
fn find_target_standalone_window(
    app: &AppHandle,
    plugin_id: &str,
    command: &str,
) -> Option<tauri::WebviewWindow> {
    // 1. AI Portal 的各模型独立官网窗口（支持新 fbrowser_ai 前缀与旧 ubrowser_ai 兼容）
    if is_ai_portal_provider_command(plugin_id, command) {
        let win_id = format!("fbrowser_ai_{command}");
        if let Some(win) = app.get_webview_window(&win_id) {
            return Some(win);
        }
        let legacy_win_id = format!("ubrowser_ai_{command}");
        if let Some(win) = app.get_webview_window(&legacy_win_id) {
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
            // 区域/窗口截图：原生覆盖层（Snipaste 式）内部完成隐藏窗口、冻结框选与原位编辑
            if cmd == "area" {
                if let Err(e) = tauri::async_runtime::block_on(
                    crate::commands::screenshot::capture_area_native(app_clone, Some("area".into()), None, None),
                ) {
                    log::error!("[shortcut] area capture failed: {e}");
                }
                return;
            }
            if cmd == "window" {
                if let Err(e) = tauri::async_runtime::block_on(
                    crate::commands::screenshot::capture_area_native(app_clone, Some("window".into()), None, None),
                ) {
                    log::error!("[shortcut] window capture failed: {e}");
                }
                return;
            }
            let result = tauri::async_runtime::block_on(
                crate::commands::screenshot::capture_fullscreen(app_clone.clone(), None),
            );
            match result {
                Ok(res) => {
                    if let Err(e) = crate::commands::screenshot::open_editor_window(
                        &app_clone,
                        &res.path,
                        res.width,
                        res.height,
                    ) {
                        log::error!("[shortcut] open screenshot editor failed: {e}");
                    }
                }
                Err(e) => log::error!("[shortcut] fullscreen capture failed: {e}"),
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
                            crate::commands::system::show_notification(title.into(), e)
                        {
                            log::warn!("[system-control] 发送失败通知失败: {ne}");
                        }
                        // 失败时重新显示主窗，避免静默失败
                        crate::show_window(&app_clone);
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
        crate::show_window(app);
        return;
    }

    // 1. 优先检查是否有针对该插件/命令的独立窗口（如 DeepSeek 官网窗口或分离窗口）
    if let Some(standalone_win) = find_target_standalone_window(app, plugin_id, command) {
        if standalone_win.is_visible().unwrap_or(false) {
            // 独立窗口当前已显示：按快捷键将其隐藏（Toggle 关闭效果）
            let _ = standalone_win.hide();
            return;
        } else {
            // 独立窗口已存在但处于隐藏状态：直接唤醒并聚焦，无需唤醒 launcher
            let _ = standalone_win.show();
            let _ = standalone_win.set_focus();
            if let Some(launcher) = app.get_webview_window("launcher") {
                if launcher.is_visible().unwrap_or(false) {
                    let _ = launcher.hide();
                }
            }
            return;
        }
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
        crate::show_window(&app_clone);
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
fn register_shortcut(
    app: &AppHandle,
    shortcut: &str,
    owner: ShortcutOwner,
) -> Result<String, String> {
    let canonical = normalize_shortcut(shortcut)?;

    // 冲突检测：同一快捷键已被其他操作占用时报错
    {
        let reg = registry().lock().unwrap();
        if let Some(existing) = reg.owners.get(&canonical) {
            if existing != &owner {
                return Err(format!("快捷键 {shortcut} 已被其他操作使用"));
            }
        }
    }

    // 已注册（同一归属）时先卸载再注册，避免重复注册报错
    let is_registered = {
        let reg = registry().lock().unwrap();
        reg.owners.contains_key(&canonical)
    };
    if is_registered {
        let _ = app.global_shortcut().unregister(canonical.as_str());
    }

    let parsed: Shortcut = canonical.parse().map_err(|e: ShortcutParseError| e.to_string())?;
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
                ShortcutOwner::LauncherToggle => crate::toggle_window(app),
                ShortcutOwner::OpenPlugin { plugin_id, command } => {
                    open_plugin(app, plugin_id, command)
                }
                ShortcutOwner::SuperPanel => {
                    trigger_super_panel(app);
                }
            }
        })
        .map_err(|e| format!("注册全局快捷键失败：{e}"))?;

    registry().lock().unwrap().owners.insert(canonical.clone(), owner);
    Ok(canonical)
}

/// 卸载全局快捷键并清理注册表
fn unregister_shortcut(app: &AppHandle, shortcut: &str) {
    if let Ok(canonical) = normalize_shortcut(shortcut) {
        let _ = app.global_shortcut().unregister(canonical.as_str());
        registry().lock().unwrap().owners.remove(&canonical);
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
    if !super_panel.is_empty() {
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
pub fn set_launcher_shortcut(app: &AppHandle, shortcut: &str) -> Result<String, String> {
    let canonical = normalize_shortcut(shortcut)?;

    // 不允许与插件快捷键冲突
    {
        let reg = registry().lock().unwrap();
        if let Some(existing) = reg.owners.get(&canonical) {
            if existing != &ShortcutOwner::LauncherToggle {
                return Err(format!("快捷键 {shortcut} 已被插件快捷键占用"));
            }
        }
    }

    // 卸载旧的唤起快捷键
    let old = get_launcher_shortcut();
    if normalize_shortcut(&old).as_ref() != Ok(&canonical) {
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
) -> Result<String, String> {
    let owner = ShortcutOwner::OpenPlugin {
        plugin_id: plugin_id.into(),
        command: command_name.into(),
    };

    // 预检冲突：新快捷键已被其它操作占用时直接报错，避免误删旧快捷键
    if !shortcut.trim().is_empty() {
        let canonical = normalize_shortcut(shortcut)?;
        let reg = registry().lock().unwrap();
        if let Some(existing) = reg.owners.get(&canonical) {
            if existing != &owner {
                return Err(format!("快捷键 {shortcut} 已被其他操作使用"));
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
pub fn set_super_panel_shortcut(app: &AppHandle, shortcut: &str) -> Result<String, String> {
    // 卸载旧快捷键
    let old = get_super_panel_shortcut();
    if !old.is_empty() {
        unregister_shortcut(app, &old);
    }

    if shortcut.trim().is_empty() {
        settings_service::set_setting("super_panel_shortcut", "");
        return Ok(String::new());
    }

    let canonical = register_shortcut(app, shortcut, ShortcutOwner::SuperPanel)?;
    settings_service::set_setting("super_panel_shortcut", &canonical);
    Ok(canonical)
}

/// 触发超级面板（旧版 — 在 launcher 窗口内显示 overlay）
///
/// 保留兼容性，实际转发到 v2 版本
fn trigger_super_panel(app: &AppHandle) {
    trigger_super_panel_v2(app);
}

/// 触发超级面板 v2 — 独立窗口弹出 + 智能预览
///
/// 工作流程：
/// 1. 后台线程：获取鼠标位置、活动窗口、选中文本、内容匹配、智能预览
/// 2. 主线程：创建/复用窗口 + emit 事件（macOS 要求窗口操作在主线程）
///
/// @param app Tauri 应用句柄
pub fn trigger_super_panel_v2(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        // ── 后台线程：数据采集（可能阻塞，不能放主线程） ──

        // 1. 获取鼠标位置（在任何操作之前获取，确保准确）
        let cursor_pos = get_cursor_position_native();

        // 2. 获取当前活动窗口信息（在模拟 Cmd+C 前获取，因为 Fasty 窗口弹出后会改变焦点）
        let window_info = crate::services::window_detector::get_active_window().ok();

        // 3. 获取选中文本或 Finder 选中文件
        let is_finder = window_info.as_ref().map(|w| w.app_name == "Finder").unwrap_or(false);
        let finder_files = if is_finder {
            crate::services::window_detector::get_finder_selection().unwrap_or_default()
        } else {
            Vec::new()
        };

        let selected = if finder_files.is_empty() {
            match crate::services::window_detector::get_selected_text() {
                Ok(text) => text,
                Err(e) => {
                    log::warn!("获取选中文本失败: {e}");
                    String::new()
                }
            }
        } else {
            finder_files.join("\n")
        };

        // 4. 收集匹配结果
        let pm = crate::services::plugin_manager::get_plugin_manager();
        let pm = pm.lock().expect("插件管理器锁被污染");

        let mut results = Vec::new();

        if !finder_files.is_empty() {
            results.extend(pm.match_files(&finder_files));
        } else if !selected.is_empty() {
            results.extend(pm.match_content_all(&selected));
        }

        if let Some(ref info) = window_info {
            results.extend(pm.match_window(info));
        }

        drop(pm);

        // 5. 智能预览检测
        let previews = if !finder_files.is_empty() {
            vec![crate::services::smart_preview::SmartPreview::FinderSelection {
                count: finder_files.len(),
                paths: finder_files.clone(),
                summary: format!("已在访达中选中 {} 个文件/文件夹", finder_files.len()),
            }]
        } else if !selected.is_empty() {
            crate::services::smart_preview::detect(&selected)
        } else {
            vec![]
        };

        // ── 主线程：窗口操作 + 事件发送 ──
        // Tauri 2 / macOS 要求窗口创建和操作必须在主线程
        let app_main = app.clone();
        let _ = app.run_on_main_thread(move || {
            // 实时获取准备呼出窗口瞬间的光标位置（消除后台 Cmd+C 采集期间的延迟与微小漂移）
            let real_cursor = get_realtime_cursor_position();
            let (target_x, target_y) = if real_cursor != (0.0, 0.0) {
                real_cursor
            } else {
                cursor_pos
            };

            // 显示并聚焦超级面板窗口，计算最佳弹出方向
            let (_adj_x, _adj_y, dir_x, dir_y, applied_h) = show_super_panel_window(&app_main, target_x, target_y);

            // 发送数据事件，将选区、匹配项及弹出方向与真实高度传递给前端
            let _ = app_main.emit("super-panel-show-v2", serde_json::json!({
                "selectedText": selected,
                "windowInfo": window_info,
                "matches": results,
                "previews": previews,
                "cursorPosition": { "x": target_x, "y": target_y },
                "direction": { "x": dir_x, "y": dir_y },
                "initialHeight": applied_h,
            }));
        });
    });
}

/// 使用原生方式超快速获取实时硬件光标位置（直接通过 CoreGraphics FFI，耗时 <0.05ms）
pub fn get_realtime_cursor_position() -> (f64, f64) {
    #[repr(C)]
    #[derive(Debug, Clone, Copy)]
    struct CGPoint {
        x: f64,
        y: f64,
    }
    extern "C" {
        fn CGEventCreate(source: *const std::ffi::c_void) -> *mut std::ffi::c_void;
        fn CGEventGetLocation(event: *mut std::ffi::c_void) -> CGPoint;
        fn CFRelease(cf: *const std::ffi::c_void);
    }
    unsafe {
        let event = CGEventCreate(std::ptr::null());
        if !event.is_null() {
            let loc = CGEventGetLocation(event);
            CFRelease(event);
            return (loc.x, loc.y);
        }
    }

    if let Some(pos) = crate::services::mouse_listener::get_last_cursor_position() {
        return pos;
    }

    (500.0, 300.0)
}

/// 兼容别名
fn get_cursor_position_native() -> (f64, f64) {
    get_realtime_cursor_position()
}

/// 记录超级面板最近一次显示的时间戳（毫秒），用于失焦保护期判断
static SUPER_PANEL_LAST_SHOWN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

fn mark_super_panel_shown() {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    SUPER_PANEL_LAST_SHOWN.store(now, std::sync::atomic::Ordering::SeqCst);
}

/// 为超级面板窗口挂载失焦自动隐藏处理器（含 650ms 保护期，避免鼠标松手底层窗口抢焦导致闪退）
fn attach_super_panel_focus_handler(win: &tauri::WebviewWindow) {
    let w = win.clone();
    win.on_window_event(move |event| {
        if let tauri::WindowEvent::Focused(focused) = event {
            if !focused {
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64;
                let elapsed = now.saturating_sub(SUPER_PANEL_LAST_SHOWN.load(std::sync::atomic::Ordering::SeqCst));
                if elapsed < 650 {
                    log::info!("超级面板显示后处于保护期 ({}ms < 650ms)，忽略失焦，自动重新聚焦", elapsed);
                    let w_focus = w.clone();
                    tauri::async_runtime::spawn(async move {
                        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
                        let _ = w_focus.set_focus();
                    });
                    return;
                }
                let _ = w.hide();
            }
        }
    });
}

/// 显示器在全局虚拟坐标空间中的几何矩形（逻辑点）
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ScreenBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// 获取 macOS 所有活跃显示器的逻辑 Bounds 列表（Core Graphics 原生，极速零开销）
pub fn get_all_screen_bounds() -> Vec<ScreenBounds> {
    #[repr(C)]
    #[derive(Debug, Clone, Copy)]
    struct CGPoint {
        x: f64,
        y: f64,
    }
    #[repr(C)]
    #[derive(Debug, Clone, Copy)]
    struct CGSize {
        width: f64,
        height: f64,
    }
    #[repr(C)]
    #[derive(Debug, Clone, Copy)]
    struct CGRect {
        origin: CGPoint,
        size: CGSize,
    }

    extern "C" {
        fn CGGetActiveDisplayList(
            max_displays: u32,
            active_displays: *mut u32,
            display_count: *mut u32,
        ) -> i32;
        fn CGDisplayBounds(display: u32) -> CGRect;
        fn CGMainDisplayID() -> u32;
    }

    unsafe {
        let mut displays = [0u32; 16];
        let mut count = 0u32;
        let err = CGGetActiveDisplayList(16, displays.as_mut_ptr(), &mut count);
        if err == 0 && count > 0 {
            let mut list = Vec::with_capacity(count as usize);
            for i in 0..count as usize {
                let rect = CGDisplayBounds(displays[i]);
                if rect.size.width > 0.0 && rect.size.height > 0.0 {
                    list.push(ScreenBounds {
                        x: rect.origin.x,
                        y: rect.origin.y,
                        width: rect.size.width,
                        height: rect.size.height,
                    });
                }
            }
            if !list.is_empty() {
                return list;
            }
        }

        // 兜底主屏
        let main_id = CGMainDisplayID();
        let rect = CGDisplayBounds(main_id);
        vec![ScreenBounds {
            x: rect.origin.x,
            y: rect.origin.y,
            width: if rect.size.width > 0.0 { rect.size.width } else { 1920.0 },
            height: if rect.size.height > 0.0 { rect.size.height } else { 1080.0 },
        }]
    }
}

/// 根据全局光标坐标定位其所属的显示器
pub fn find_screen_for_cursor(screens: &[ScreenBounds], cursor_x: f64, cursor_y: f64) -> ScreenBounds {
    // 1. 优先判定光标精准落在哪个显示器矩形内 [x, x+w) × [y, y+h)
    for screen in screens {
        if cursor_x >= screen.x
            && cursor_x < screen.x + screen.width
            && cursor_y >= screen.y
            && cursor_y < screen.y + screen.height
        {
            return *screen;
        }
    }

    // 2. 次选：如果因边缘缝隙未命中任何矩形，寻找中心点欧氏距离最近的显示器
    if let Some(&closest) = screens.iter().min_by(|a, b| {
        let center_a_x = a.x + a.width / 2.0;
        let center_a_y = a.y + a.height / 2.0;
        let dist_a = (cursor_x - center_a_x).powi(2) + (cursor_y - center_a_y).powi(2);

        let center_b_x = b.x + b.width / 2.0;
        let center_b_y = b.y + b.height / 2.0;
        let dist_b = (cursor_x - center_b_x).powi(2) + (cursor_y - center_b_y).powi(2);

        dist_a.partial_cmp(&dist_b).unwrap_or(std::cmp::Ordering::Equal)
    }) {
        return closest;
    }

    // 兜底
    ScreenBounds {
        x: 0.0,
        y: 0.0,
        width: 1920.0,
        height: 1080.0,
    }
}

/// 计算超级面板窗口在目标屏幕上的最佳弹出坐标与弹出方向
///
/// 遵循 macOS 原生上下文浮层交互设计：
/// - 水平方向：默认向光标右侧展开；若右侧边缘空间不足且左侧空间更大，自动反转为向光标左侧展开；
/// - 垂直方向：默认向光标下方展开；若底部边缘空间不足且上方空间更大，自动反转为向光标上方展开；
/// - 安全约束：严格受限于目标显示器的可见工作区边界（避让顶部菜单栏与四周安全边距）。
pub fn calc_super_panel_position(
    screen: &ScreenBounds,
    cursor_x: f64,
    cursor_y: f64,
    panel_w: f64,
    panel_h: f64,
) -> (f64, f64, &'static str, &'static str) {
    const MARGIN: f64 = 8.0;
    const MARGIN_TOP: f64 = 28.0; // 避让 macOS 菜单栏与顶部呼吸感
    const OFFSET: f64 = 6.0;     // 距离光标 6px，严格满足 <=10px 业界标准且避免遮挡指针

    let screen_left = screen.x + MARGIN;
    let screen_right = screen.x + screen.width - MARGIN;
    let screen_top = screen.y + MARGIN_TOP;
    let screen_bottom = screen.y + screen.height - MARGIN;

    // ── 水平方向决策 ──
    let right_space = screen_right - (cursor_x + OFFSET);
    let left_space = (cursor_x - OFFSET) - screen_left;

    let (target_x, dir_x) = if right_space >= panel_w {
        // 右侧空间充足：向右展开
        (cursor_x + OFFSET, "right")
    } else if left_space >= panel_w || left_space > right_space {
        // 右侧空间不足，且左侧空间充足（或左侧更大）：向左展开
        (cursor_x - panel_w - OFFSET, "left")
    } else {
        // 两侧都较局促，向右展开由后续 clamp 兜底
        (cursor_x + OFFSET, "right")
    };

    // ── 垂直方向决策 ──
    let bottom_space = screen_bottom - (cursor_y + OFFSET);
    let top_space = (cursor_y - OFFSET) - screen_top;

    let (target_y, dir_y) = if bottom_space >= panel_h {
        // 下方空间充足：向下展开
        (cursor_y + OFFSET, "down")
    } else if top_space >= panel_h || top_space > bottom_space {
        // 下方空间不足，且上方空间充足（或上方更大）：向上展开
        (cursor_y - panel_h - OFFSET, "up")
    } else {
        // 两侧都较局促，向下展开由后续 clamp 兜底
        (cursor_y + OFFSET, "down")
    };

    // ── 目标显示器安全边界约束（确保 100% 完整显示在当前显示器内部） ──
    let max_x = (screen_right - panel_w).max(screen_left);
    let max_y = (screen_bottom - panel_h).max(screen_top);

    let final_x = target_x.clamp(screen_left, max_x);
    let final_y = target_y.clamp(screen_top, max_y);

    (final_x, final_y, dir_x, dir_y)
}

/// 创建或复用超级面板独立窗口，定位到指定坐标（支持多显示器跟随与边缘自适应弹出）
///
/// @param app Tauri 应用句柄
/// @param x 光标 X 坐标（屏幕逻辑点）
/// @param y 光标 Y 坐标（屏幕逻辑点）
/// @return (adj_x, adj_y, dir_x, dir_y, applied_height)
fn show_super_panel_window(app: &AppHandle, x: f64, y: f64) -> (f64, f64, &'static str, &'static str, f64) {
    use tauri::WebviewWindowBuilder;
    use tauri::WebviewUrl;

    let panel_width = 390.0_f64;
    let mut panel_height = 320.0_f64;

    // 若窗口已存在，读取当前窗口的逻辑高度，避免写死 500px 造成高度计算偏差
    if let Some(win) = app.get_webview_window("super-panel") {
        if let Ok(size) = win.inner_size() {
            if let Ok(scale) = win.scale_factor() {
                let logical_h = size.height as f64 / scale;
                if (100.0..=800.0).contains(&logical_h) {
                    panel_height = logical_h;
                }
            }
        }
    }

    // 1. 获取所有活跃显示器，精确定位光标所属的目标屏幕
    let screens = get_all_screen_bounds();
    let screen = find_screen_for_cursor(&screens, x, y);

    // 2. 智能计算弹出方向与防越界坐标
    let (adj_x, adj_y, dir_x, dir_y) = calc_super_panel_position(&screen, x, y, panel_width, panel_height);

    mark_super_panel_shown();

    if let Some(win) = app.get_webview_window("super-panel") {
        // 复用已有窗口：仅平滑重置位置并展示，切勿强制重设尺寸或 eval，避免屏幕闪烁与抖动
        let _ = win.set_position(tauri::LogicalPosition::new(adj_x, adj_y));
        let _ = win.show();
        let _ = win.set_focus();
    } else {
        // 首次创建超级面板窗口
        let mut builder = WebviewWindowBuilder::new(
            app,
            "super-panel",
            WebviewUrl::App("/#/super-panel".into()),
        )
        .title("Super Panel")
        .inner_size(panel_width, panel_height)
        .position(adj_x, adj_y)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(true)
        .visible(true)
        .focused(true);

        #[cfg(target_os = "macos")]
        {
            builder = builder.effects(tauri::utils::config::WindowEffectsConfig {
                effects: vec![tauri::window::Effect::HudWindow],
                state: Some(tauri::window::EffectState::Active),
                radius: Some(16.0),
                color: None,
            });
        }

        match builder.build() {
            Ok(win) => {
                attach_super_panel_focus_handler(&win);
            }
            Err(e) => {
                log::error!("创建超级面板窗口失败: {e}");
                // fallback: 使用 launcher 窗口
                crate::show_window(app);
            }
        }
    }

    (adj_x, adj_y, dir_x, dir_y, panel_height)
}

/// 预热超级面板窗口（后台静默创建隐藏窗口，避免首次呼出时的启动延迟与白屏）
///
/// @param app Tauri 应用句柄
pub fn prewarm_super_panel_window(app: &AppHandle) {
    if app.get_webview_window("super-panel").is_some() {
        return;
    }
    use tauri::WebviewUrl;
    use tauri::WebviewWindowBuilder;

    let panel_width = 390.0_f64;
    let panel_height = 320.0_f64;

    let mut builder = WebviewWindowBuilder::new(
        app,
        "super-panel",
        WebviewUrl::App("/#/super-panel".into()),
    )
    .title("Super Panel")
    .inner_size(panel_width, panel_height)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .skip_taskbar(true)
    .shadow(true)
    .visible(false);

    #[cfg(target_os = "macos")]
    {
        builder = builder.effects(tauri::utils::config::WindowEffectsConfig {
            effects: vec![tauri::window::Effect::HudWindow],
            state: Some(tauri::window::EffectState::Active),
            radius: Some(16.0),
            color: None,
        });
    }

    match builder.build() {
        Ok(win) => {
            attach_super_panel_focus_handler(&win);
            log::info!("超级面板窗口预热创建就绪");
        }
        Err(e) => {
            log::warn!("超级面板窗口预热创建失败: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_shortcut() {
        assert_eq!(normalize_shortcut("Option+Space"), Ok("alt+Space".into()));
        assert_eq!(
            normalize_shortcut("Command+Shift+K"),
            Ok("shift+super+KeyK".into())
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
    fn test_is_ai_portal_provider_command() {
        assert!(is_ai_portal_provider_command("ai-portal", "deepseek"));
        assert!(is_ai_portal_provider_command("ai-portal", "chatgpt"));
        assert!(is_ai_portal_provider_command("ai-portal", "gemini"));
        assert!(is_ai_portal_provider_command("ai-portal", "doubao"));
        assert!(is_ai_portal_provider_command("ai-portal", "kimi"));
        assert!(is_ai_portal_provider_command("ai-portal", "glm"));
        assert!(!is_ai_portal_provider_command("ai-portal", "settings"));
        assert!(!is_ai_portal_provider_command("ai-portal", ""));
        assert!(!is_ai_portal_provider_command("calc-pad", "deepseek"));
    }

    #[test]
    fn test_find_screen_for_cursor_multi_monitor() {
        let screens = vec![
            ScreenBounds { x: -1920.0, y: 0.0, width: 1920.0, height: 1080.0 }, // 左侧副屏
            ScreenBounds { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 },     // 主屏
            ScreenBounds { x: 1920.0, y: 0.0, width: 1920.0, height: 1080.0 },  // 右侧副屏
            ScreenBounds { x: 0.0, y: -1080.0, width: 1920.0, height: 1080.0 }, // 上方副屏
        ];

        // 光标在左侧副屏
        let s1 = find_screen_for_cursor(&screens, -500.0, 300.0);
        assert_eq!(s1.x, -1920.0);

        // 光标在主屏
        let s2 = find_screen_for_cursor(&screens, 500.0, 300.0);
        assert_eq!(s2.x, 0.0);

        // 光标在右侧副屏
        let s3 = find_screen_for_cursor(&screens, 2500.0, 300.0);
        assert_eq!(s3.x, 1920.0);

        // 光标在上方副屏
        let s4 = find_screen_for_cursor(&screens, 500.0, -500.0);
        assert_eq!(s4.y, -1080.0);
    }

    #[test]
    fn test_calc_super_panel_position_normal() {
        let screen = ScreenBounds { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 };
        let (x, y, dir_x, dir_y) = calc_super_panel_position(&screen, 200.0, 200.0, 390.0, 320.0);
        // 空间充足：默认向右下方展开（带 6px offset，严格 <=10px）
        assert_eq!(x, 206.0);
        assert_eq!(y, 206.0);
        assert_eq!(dir_x, "right");
        assert_eq!(dir_y, "down");
        assert_eq!(x - 200.0, 6.0);
        assert_eq!(y - 200.0, 6.0);
    }

    #[test]
    fn test_calc_super_panel_position_right_edge_reversal() {
        let screen = ScreenBounds { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 };
        // 靠近右边缘（如 x=1800，右侧仅剩 120px，不足 390px）
        let (x, y, dir_x, dir_y) = calc_super_panel_position(&screen, 1800.0, 200.0, 390.0, 320.0);
        // 自动反转为向左展开：1800 - 390 - 6 = 1404
        assert_eq!(x, 1404.0);
        assert_eq!(y, 206.0);
        assert_eq!(dir_x, "left");
        assert_eq!(dir_y, "down");
        // 右边缘距光标恰好 6px
        assert_eq!(1800.0 - (x + 390.0), 6.0);
    }

    #[test]
    fn test_calc_super_panel_position_bottom_edge_reversal() {
        let screen = ScreenBounds { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 };
        // 靠近底边缘（如 y=950，下方仅剩 130px，不足 320px）
        let (x, y, dir_x, dir_y) = calc_super_panel_position(&screen, 200.0, 950.0, 390.0, 320.0);
        // 水平向右展开：206
        assert_eq!(x, 206.0);
        // 垂直自动反转为向上展开：950 - 320 - 6 = 624
        assert_eq!(y, 624.0);
        assert_eq!(dir_x, "right");
        assert_eq!(dir_y, "up");
        // 面板底边距光标恰好 6px（严格 <=10px，无空悬缝隙）
        assert_eq!(950.0 - (y + 320.0), 6.0);
    }

    #[test]
    fn test_calc_super_panel_position_corner_double_reversal() {
        let screen = ScreenBounds { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 };
        // 处于右下角（如 x=1850, y=1000）
        let (x, y, dir_x, dir_y) = calc_super_panel_position(&screen, 1850.0, 1000.0, 390.0, 320.0);
        // 水平向左反转：1850 - 390 - 6 = 1454
        assert_eq!(x, 1454.0);
        // 垂直向上反转：1000 - 320 - 6 = 674
        assert_eq!(y, 674.0);
        assert_eq!(dir_x, "left");
        assert_eq!(dir_y, "up");
        assert_eq!(1850.0 - (x + 390.0), 6.0);
        assert_eq!(1000.0 - (y + 320.0), 6.0);
    }

    #[test]
    fn test_calc_super_panel_position_secondary_monitor_negative_bounds() {
        // 左侧副屏：x 范围 [-1920, 0]，y 范围 [0, 1080]
        let screen = ScreenBounds { x: -1920.0, y: 0.0, width: 1920.0, height: 1080.0 };

        // 位于左侧副屏中央
        let (x, y, dir_x, dir_y) = calc_super_panel_position(&screen, -1000.0, 300.0, 390.0, 320.0);
        assert_eq!(x, -994.0);
        assert_eq!(y, 306.0);
        assert_eq!(dir_x, "right");
        assert_eq!(dir_y, "down");
        // 绝不溢出到主屏
        assert!(x < 0.0);

        // 位于左侧副屏右下角（靠近主屏分界线与底边）：应向左、向上反转展开
        let (rx, ry, rdir_x, rdir_y) = calc_super_panel_position(&screen, -50.0, 1000.0, 390.0, 320.0);
        assert_eq!(rx, -50.0 - 390.0 - 6.0); // -446.0
        assert_eq!(ry, 1000.0 - 320.0 - 6.0); // 674.0
        assert_eq!(rdir_x, "left");
        assert_eq!(rdir_y, "up");
        assert!(rx >= screen.x + 8.0 && rx + 390.0 <= screen.x + screen.width - 8.0);
    }
}