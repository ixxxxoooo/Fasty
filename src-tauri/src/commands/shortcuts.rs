// @author ixxxxoooo
//! 快捷键相关 Tauri 命令

use crate::models::PluginShortcut;
use crate::services::shortcut_service;
use tauri::AppHandle;

/// 获取当前唤起 Launcher 的全局快捷键
#[tauri::command]
pub fn get_launcher_shortcut() -> String {
    shortcut_service::get_launcher_shortcut()
}

/// 更新唤起 Launcher 的全局快捷键
///
/// # 参数
/// - `shortcut`: 新快捷键，如 "Option+Space"
///
/// # 返回值
/// 规范化后的快捷键，无效或冲突时返回错误
#[tauri::command]
pub fn set_launcher_shortcut(app: AppHandle, shortcut: String) -> Result<String, String> {
    shortcut_service::set_launcher_shortcut(&app, &shortcut)
}

/// 获取全部自定义插件快捷键
#[tauri::command]
pub fn get_plugin_shortcuts() -> Vec<PluginShortcut> {
    shortcut_service::get_plugin_shortcuts()
}

/// 更新指定插件命令的全局快捷键（空字符串表示清除）
///
/// # 参数
/// - `plugin_id`: 插件 ID
/// - `command_name`: 命令名称
/// - `shortcut`: 新快捷键，空字符串清除
///
/// # 返回值
/// 规范化后的快捷键，无效或冲突时返回错误
#[tauri::command]
pub fn set_plugin_shortcut(
    app: AppHandle,
    plugin_id: String,
    command_name: String,
    shortcut: String,
) -> Result<String, String> {
    shortcut_service::set_plugin_shortcut(&app, &plugin_id, &command_name, &shortcut)
}

/// 录制快捷键时挂起/恢复全局快捷键触发
///
/// # 参数
/// - `suspended`: true=挂起（录制中），false=恢复
#[tauri::command]
pub fn set_shortcuts_suspended(suspended: bool) {
    shortcut_service::set_shortcuts_suspended(suspended);
}

/// 查询全局快捷键是否处于挂起状态（录制快捷键时使用）
#[tauri::command]
pub fn is_shortcuts_suspended() -> bool {
    shortcut_service::is_shortcuts_suspended()
}

/// 获取超级面板的全局快捷键
#[tauri::command]
pub fn get_super_panel_shortcut() -> String {
    shortcut_service::get_super_panel_shortcut()
}

/// 更新超级面板的全局快捷键
///
/// # 参数
/// - `shortcut`: 新快捷键，空字符串表示禁用
///
/// # 返回值
/// 规范化后的快捷键
#[tauri::command]
pub fn set_super_panel_shortcut(app: AppHandle, shortcut: String) -> Result<String, String> {
    shortcut_service::set_super_panel_shortcut(&app, &shortcut)
}

// ─────────────────────── 超级面板配置 ───────────────────────

/// 获取超级面板鼠标触发是否启用
#[tauri::command]
pub fn get_super_panel_mouse_enabled() -> bool {
    crate::services::settings_service::get_setting("super_panel_mouse_enabled")
        .map(|v| v == "true")
        .unwrap_or(true)
}

/// 设置超级面板鼠标触发开关
///
/// @param app Tauri 应用句柄
/// @param enabled 是否启用
#[tauri::command]
pub fn set_super_panel_mouse_enabled(app: AppHandle, enabled: bool) {
    crate::services::settings_service::set_setting(
        "super_panel_mouse_enabled",
        if enabled { "true" } else { "false" },
    );
    // 动态启停鼠标监听
    if enabled {
        crate::services::mouse_listener::start_mouse_listener(app);
    } else {
        crate::services::mouse_listener::stop_mouse_listener();
    }
}

/// 获取超级面板鼠标长按阈值（毫秒）
#[tauri::command]
pub fn get_super_panel_mouse_threshold() -> u64 {
    crate::services::settings_service::get_setting("super_panel_mouse_threshold")
        .and_then(|v| v.parse().ok())
        .unwrap_or(500)
}

/// 设置超级面板鼠标长按阈值（毫秒）
///
/// @param threshold 阈值，范围 50~1500；中键触发不受此限制（按下即触发）
#[tauri::command]
pub fn set_super_panel_mouse_threshold(threshold: u64) -> Result<(), String> {
    if !(50..=1500).contains(&threshold) {
        return Err("阈值范围: 50~1500 毫秒".to_string());
    }
    crate::services::settings_service::set_setting(
        "super_panel_mouse_threshold",
        &threshold.to_string(),
    );
    // 同步到监听线程缓存，无需重启即可生效
    crate::services::mouse_listener::set_mouse_threshold(threshold);
    Ok(())
}

/// 获取超级面板鼠标中键触发是否启用
#[tauri::command]
pub fn get_super_panel_middle_click_enabled() -> bool {
    crate::services::settings_service::get_setting("super_panel_middle_click_enabled")
        .map(|v| v == "true")
        .unwrap_or(false)
}

/// 设置超级面板鼠标中键触发开关
#[tauri::command]
pub fn set_super_panel_middle_click_enabled(app: AppHandle, enabled: bool) {
    crate::services::settings_service::set_setting(
        "super_panel_middle_click_enabled",
        if enabled { "true" } else { "false" },
    );
    crate::services::mouse_listener::set_middle_click_enabled(enabled);
    // 如果中键开启且监听器未启动，则启动监听器
    if enabled && !crate::services::mouse_listener::is_listener_running() {
        crate::services::mouse_listener::start_mouse_listener(app);
    }
}

/// 将文本写入剪贴板并模拟 Cmd+V 替换原选中文本
#[tauri::command]
pub fn paste_and_replace_text(text: String) -> Result<(), String> {
    crate::services::window_detector::paste_and_replace_text(&text)
}

/// 让 Fasty 应用失去焦点并延时模拟 Cmd+V 粘贴到目标应用
///
/// 完整流程：
/// 1. 检查辅助功能权限（缺失时打日志，仍尝试粘贴）
/// 2. 主线程同步 `[NSApp hide:nil]`，macOS 激活上一个前台应用
/// 3. 等待焦点切换（默认 250ms）
/// 4. CGEvent(HID source) 模拟 Cmd+V；失败则回退 AppleScript
/// 5. 恢复被隐藏的辅助窗口（不抢焦点）
///
/// @param delay_ms 延迟毫秒数，默认 250ms
#[tauri::command]
pub fn simulate_paste(delay_ms: Option<u64>) -> Result<(), String> {
    let delay = delay_ms.unwrap_or(250);

    #[cfg(target_os = "macos")]
    {
        let status = crate::services::accessibility::get_accessibility_status();
        if !status.trusted {
            log::warn!("[paste] {}", status.hint);
        }
    }

    std::thread::spawn(move || {
        // 1. 同步失焦，确保 hide 完成后再等待/粘贴
        crate::services::window_detector::deactivate_app();
        // 2. 等待宿主应用重新获得键盘焦点
        std::thread::sleep(std::time::Duration::from_millis(delay));
        // 3. 模拟 Cmd+V（CGEvent → AppleScript 回退）
        crate::services::window_detector::simulate_paste();
        // 4. 恢复辅助窗口
        std::thread::sleep(std::time::Duration::from_millis(120));
        crate::services::window_detector::restore_app_windows();
    });
    Ok(())
}

/// 获取当前在 Finder 中选中的文件列表
#[tauri::command]
pub fn get_finder_selection() -> Result<Vec<String>, String> {
    crate::services::window_detector::get_finder_selection()
}

/// 立即主动触发超级面板弹出
#[tauri::command]
pub fn trigger_super_panel(app: AppHandle) {
    crate::services::shortcut_service::trigger_super_panel_v2(&app);
}

/// 智能预览检测
///
/// @param text 待检测的文本
/// @returns 检测到的预览类型列表
#[tauri::command]
pub fn smart_preview_detect(text: String) -> Vec<crate::services::smart_preview::SmartPreview> {
    crate::services::smart_preview::detect(&text)
}

// ─────────────────────── 辅助功能权限 ───────────────────────

/// 检查 macOS 辅助功能权限（布尔快捷接口）
#[tauri::command]
pub fn check_accessibility_permission() -> bool {
    crate::services::accessibility::get_accessibility_status().trusted
}

/// 获取辅助功能权限诊断详情（路径 / 是否 .app / 排查说明）
#[tauri::command]
pub fn get_accessibility_status() -> crate::services::accessibility::AccessibilityStatus {
    crate::services::accessibility::get_accessibility_status()
}

/// 请求 macOS 辅助功能权限（弹出系统授权引导）
#[tauri::command]
pub fn request_accessibility_permission() -> bool {
    #[cfg(target_os = "macos")]
    {
        // 先弹系统 prompt，再打开设置页方便用户勾选正确二进制
        let granted = macos_accessibility_client::accessibility::application_is_trusted_with_prompt();
        let _ = crate::services::accessibility::open_accessibility_settings();
        // prompt 当下往往仍返回 false（需用户勾选后重启），以实时查询为准
        if granted {
            true
        } else {
            crate::services::accessibility::get_accessibility_status().trusted
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

/// 打开系统辅助功能设置页
#[tauri::command]
pub fn open_accessibility_settings() -> Result<(), String> {
    crate::services::accessibility::open_accessibility_settings()
}

// ─────────────────────── 插件级全局快捷键（运行时注册） ───────────────────────

/// 注册插件级全局快捷键
///
/// 插件可在运行时动态注册全局快捷键，按下时通过 Tauri 事件
/// `plugin-shortcut-triggered` 通知前端。
///
/// @param plugin_id 插件 ID
/// @param shortcut 快捷键字符串（如 "CommandOrControl+Shift+K"）
/// @param callback_id 回调标识（前端用于区分不同快捷键）
#[tauri::command]
pub fn register_plugin_global_shortcut(
    app: AppHandle,
    plugin_id: String,
    shortcut: String,
    callback_id: String,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    use tauri::Emitter;

    let hotkey: tauri_plugin_global_shortcut::Shortcut = shortcut
        .parse()
        .map_err(|e| format!("无效的快捷键: {e}"))?;

    let pid = plugin_id.clone();
    let cid = callback_id.clone();
    let app2 = app.clone();

    app.global_shortcut()
        .on_shortcut(hotkey, move |_app, _shortcut, event| {
            if event.state == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                let _ = app2.emit("plugin-shortcut-triggered", serde_json::json!({
                    "pluginId": pid,
                    "callbackId": cid,
                }));
            }
        })
        .map_err(|e| format!("注册全局快捷键失败: {e}"))?;

    log::info!("插件 {} 注册全局快捷键: {}", plugin_id, shortcut);
    Ok(())
}

/// 注销插件级全局快捷键
#[tauri::command]
pub fn unregister_plugin_global_shortcut(
    app: AppHandle,
    shortcut: String,
) -> Result<(), String> {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;

    let hotkey: tauri_plugin_global_shortcut::Shortcut = shortcut
        .parse()
        .map_err(|e| format!("无效的快捷键: {e}"))?;

    app.global_shortcut()
        .unregister(hotkey)
        .map_err(|e| format!("注销全局快捷键失败: {e}"))?;

    log::info!("注销全局快捷键: {}", shortcut);
    Ok(())
}