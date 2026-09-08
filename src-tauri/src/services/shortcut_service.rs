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
fn wait_for_launcher_ui_ready(timeout_ms: u64) {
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
            let result = match cmd.as_str() {
                "area" => crate::commands::screenshot::capture_area(None),
                "fullscreen" => crate::commands::screenshot::capture_fullscreen(None),
                "window" => crate::commands::screenshot::capture_window(None),
                _ => return,
            };
            if let Ok(res) = result {
                if let Err(e) = crate::commands::screenshot::open_editor_window(
                    &app_clone,
                    &res.path,
                    res.width,
                    res.height,
                ) {
                    log::error!("{e}");
                }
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
            // 1. 优先发送数据事件，让 Webview 在窗口呈现前就完成响应式数据更新
            let _ = app_main.emit("super-panel-show-v2", serde_json::json!({
                "selectedText": selected,
                "windowInfo": window_info,
                "matches": results,
                "previews": previews,
                "cursorPosition": { "x": cursor_pos.0, "y": cursor_pos.1 },
            }));

            // 2. 显示并聚焦超级面板窗口
            show_super_panel_window(&app_main, cursor_pos.0, cursor_pos.1);
        });
    });
}

/// 使用原生方式超快速获取鼠标位置（直接通过 CoreGraphics FFI，耗时 <0.1ms）
fn get_cursor_position_native() -> (f64, f64) {
    if let Some(pos) = crate::services::mouse_listener::get_last_cursor_position() {
        return pos;
    }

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
            if loc.x > 0.0 || loc.y > 0.0 {
                return (loc.x, loc.y);
            }
        }
    }

    (500.0, 300.0)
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

/// 创建或复用超级面板独立窗口，定位到指定坐标
///
/// @param app Tauri 应用句柄
/// @param x 光标 X 坐标（屏幕像素）
/// @param y 光标 Y 坐标（屏幕像素）
fn show_super_panel_window(app: &AppHandle, x: f64, y: f64) {
    use tauri::WebviewWindowBuilder;
    use tauri::WebviewUrl;

    let panel_width = 390.0_f64;
    let panel_height = 500.0_f64;

    // 获取屏幕尺寸，确保窗口不超出屏幕边界
    let (screen_w, screen_h) = get_screen_size();
    let adj_x = x.min(screen_w - panel_width - 8.0).max(8.0);
    let adj_y = y.min(screen_h - panel_height - 8.0).max(8.0);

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
    let panel_height = 500.0_f64;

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

/// 获取主屏幕尺寸
///
/// 使用 Core Graphics FFI 直接调用，避免依赖 rdev
fn get_screen_size() -> (f64, f64) {
    extern "C" {
        fn CGMainDisplayID() -> u32;
        fn CGDisplayPixelsWide(display: u32) -> usize;
        fn CGDisplayPixelsHigh(display: u32) -> usize;
    }
    unsafe {
        let display = CGMainDisplayID();
        let w = CGDisplayPixelsWide(display) as f64;
        let h = CGDisplayPixelsHigh(display) as f64;
        if w > 0.0 && h > 0.0 {
            (w, h)
        } else {
            (1920.0, 1080.0)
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
}