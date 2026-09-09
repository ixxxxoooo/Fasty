// @author ixxxxoooo
//! 插件管理相关 Tauri 命令

use crate::models::{
    ActiveWindowInfo, BackgroundTaskInfo, ContentMatchResult, PluginInfo, PluginListItem, SearchItem,
};
use crate::services::plugin_manager::{
    get_plugin_manager, wait_plugin_manager_ready, PluginManager,
};
use crate::services::search_engine::SearchEngine;

/// 获取所有插件列表
///
/// # 返回值
/// 插件信息列表
#[tauri::command]
pub async fn get_plugins() -> Vec<PluginInfo> {
    tokio::task::spawn_blocking(|| {
        // 等待异步启动完成，避免返回空列表导致前端白屏
        wait_plugin_manager_ready(5000);
        let pm = get_plugin_manager();
        let pm = pm.lock().expect("插件管理器锁被污染");
        pm.get_plugin_list()
    })
    .await
    .unwrap_or_default()
}

/// 获取精简插件列表（不含完整 manifest）
#[tauri::command]
pub async fn get_plugins_lite() -> Vec<PluginListItem> {
    tokio::task::spawn_blocking(|| {
        wait_plugin_manager_ready(5000);
        let pm = get_plugin_manager();
        let pm = pm.lock().expect("插件管理器锁被污染");
        pm.get_plugin_list_lite()
    })
    .await
    .unwrap_or_default()
}

/// 获取启动器默认插件列表（内置 + 已启用）
///
/// 数据过滤在后端完成：仅返回 `builtin` 且 `enabled` 的插件搜索项，
/// 与搜索索引共用同一映射规则（`search_engine::plugin_manifest_to_items`），
/// 前端直接渲染，不再自行拼接/过滤数据。
///
/// # 返回值
/// 默认列表搜索项（每个 feature 一条）
#[tauri::command]
pub async fn get_default_plugin_items() -> Vec<SearchItem> {
    tokio::task::spawn_blocking(|| {
        // 前端已有 bootCache 缓存 + 骨架占位兜底：未就绪时先返回空，
        // 由 plugin-index-ready 事件驱动前端异步刷新，避免首帧 IPC 挂起 5s
        wait_plugin_manager_ready(120);
        let pm = get_plugin_manager();
        let pm = pm.lock().expect("插件管理器锁被污染");
        let mut items = Vec::new();
        for plugin in &pm.plugins {
            if !plugin.enabled || !plugin.installed || !plugin.builtin {
                continue;
            }
            items.extend(SearchEngine::plugin_manifest_to_items(&plugin.manifest));
        }
        items
    })
    .await
    .unwrap_or_default()
}

/// 获取最近使用记录（已过滤被禁用插件的条目）
///
/// `recent_usage` 以 JSON 存储于 settings 表，此处仅返回仍有效（插件已启用）的记录，
/// 数据过滤在后端完成，前端不重复处理。
///
/// # 返回值
/// 最近使用搜索项列表（最多 30 条）
#[tauri::command]
pub fn get_recent_usage() -> Vec<SearchItem> {
    use crate::services::plugin_manager::wait_plugin_manager_ready;
    use crate::services::settings_service;
    // 缩短等待：未就绪时先返回未过滤记录，避免首帧 IPC 挂起（禁用插件过滤由下次刷新修正）
    wait_plugin_manager_ready(120);
    let raw = settings_service::get_setting("recent_usage").unwrap_or_default();
    if raw.is_empty() {
        return Vec::new();
    }
    let items: Vec<SearchItem> = serde_json::from_str(&raw).unwrap_or_default();

    // 插件管理器未就绪时跳过过滤，直接返回（保证首屏最近使用立即出现）
    if !crate::services::plugin_manager::is_plugin_manager_ready() {
        return items;
    }

    let pm = get_plugin_manager();
    let pm = pm.lock().expect("插件管理器锁被污染");
    items
        .into_iter()
        .filter(|item| match item.plugin_id.as_deref() {
            // 非插件条目（应用/文件/网页）直接保留
            None => true,
            // 插件条目仅保留仍启用的插件
            Some(pid) => pm
                .plugins
                .iter()
                .any(|p| p.manifest.id == pid && p.enabled && p.installed),
        })
        .collect()
}

/// 启用指定插件
///
/// # 参数
/// - `id`: 插件 ID
///
/// # 返回值
/// 成功 Ok(())，失败返回错误信息
#[tauri::command]
pub fn enable_plugin(id: String) -> Result<(), String> {
    let pm = get_plugin_manager();
    let mut pm = pm.lock().map_err(|e| e.to_string())?;
    pm.enable_plugin(&id)
}

/// 禁用指定插件
///
/// # 参数
/// - `id`: 插件 ID
///
/// # 返回值
/// 成功 Ok(())，失败返回错误信息
#[tauri::command]
pub fn disable_plugin(id: String) -> Result<(), String> {
    let pm = get_plugin_manager();
    let mut pm = pm.lock().map_err(|e| e.to_string())?;
    pm.disable_plugin(&id)
}

/// 卸载指定插件
///
/// # 参数
/// - `id`: 插件 ID
///
/// # 返回值
/// 成功 Ok(())，失败返回错误信息
#[tauri::command]
pub fn uninstall_plugin(id: String) -> Result<(), String> {
    let pm = get_plugin_manager();
    let mut pm = pm.lock().map_err(|e| e.to_string())?;
    pm.uninstall_plugin(&id)
}

/// 重新安装指定插件
///
/// # 参数
/// - `id`: 插件 ID
///
/// # 返回值
/// 成功 Ok(())，失败返回错误信息
#[tauri::command]
pub fn reinstall_plugin(id: String) -> Result<(), String> {
    let pm = get_plugin_manager();
    let mut pm = pm.lock().map_err(|e| e.to_string())?;
    pm.reinstall_plugin(&id)
}

/// 根据文本内容匹配插件
///
/// # 参数
/// - `text`: 待匹配文本
///
/// # 返回值
/// 匹配的 plugin_id，无匹配则 None
#[tauri::command]
pub fn match_content(text: String) -> Option<String> {
    let pm = get_plugin_manager();
    let pm = pm.lock().expect("插件管理器锁被污染");
    pm.match_content(&text)
}

/// 执行 mainHide 命令 — 用于搜索结果直接触发（如截图）
///
/// 类似快捷键触发逻辑，但由前端搜索结果激活
///
/// # 参数
/// - `app`: Tauri 应用句柄
/// - `plugin_id`: 插件 ID
/// - `command_name`: 命令名
#[tauri::command]
pub fn execute_main_hide_command(app: tauri::AppHandle, plugin_id: String, command_name: String) {
    log::info!(
        "执行 mainHide 命令: {plugin_id}:{command_name}"
    );
    crate::services::shortcut_service::execute_main_hide(&app, &plugin_id, &command_name);
}

/// 检查插件是否拥有指定权限
///
/// # 参数
/// - `plugin_id`: 插件 ID
/// - `permission`: 所需权限标识
///
/// # 返回值
/// true 表示插件拥有该权限
#[tauri::command]
pub fn check_plugin_permission(plugin_id: String, permission: String) -> bool {
    crate::services::plugin_manager::check_plugin_permission(&plugin_id, &permission)
}

/// 选择插件目录（原生文件对话框）
///
/// # 返回值
/// 选中的目录路径，取消则 None
#[tauri::command]
pub fn pick_plugin_directory() -> Option<String> {
    rfd::FileDialog::new()
        .set_title("选择插件目录")
        .pick_folder()
        .map(|p| p.to_string_lossy().to_string())
}

/// 安装第三方插件（从文件路径安装 — 拖拽或选择）
///
/// # 参数
/// - `source_path`: 插件目录或 zip 文件路径
///
/// # 返回值
/// 成功返回 Ok(plugin_id)，失败返回错误信息
#[tauri::command]
pub fn install_third_party_plugin(source_path: String) -> Result<String, String> {
    let source = std::path::Path::new(&source_path);

    let plugin_json = if source.is_dir() {
        source.join("plugin.json")
    } else {
        return Err("暂不支持压缩包安装，请提供插件目录".into());
    };

    if !plugin_json.exists() {
        return Err("插件目录中未找到 plugin.json".into());
    }

    let manifest = PluginManager::read_manifest(&plugin_json)
        .map_err(|e| format!("plugin.json 无效: {e}"))?;

    let user_dir = PluginManager::user_plugins_dir();
    std::fs::create_dir_all(&user_dir).map_err(|e| format!("创建插件目录失败: {e}"))?;

    let dest = user_dir.join(&manifest.id);
    if dest.exists() {
        return Err(format!("插件 {} 已存在", manifest.id));
    }

    copy_dir_recursive(source, &dest).map_err(|e| format!("复制插件文件失败: {e}"))?;

    let pm = get_plugin_manager();
    let mut pm = pm.lock().map_err(|e| e.to_string())?;
    pm.register_new_plugin(manifest.clone())?;

    Ok(manifest.id)
}

/// 获取第三方插件的资源基础路径（用于前端构建 asset:// URL）
///
/// # 参数
/// - `plugin_id`: 插件 ID
///
/// # 返回值
/// 成功返回插件目录的绝对路径，失败返回错误信息
#[tauri::command]
pub fn get_plugin_base_path(plugin_id: String) -> Result<String, String> {
    let pm = get_plugin_manager();
    let pm = pm.lock().map_err(|e| e.to_string())?;
    let plugin = pm
        .get_plugin_list()
        .into_iter()
        .find(|p| p.manifest.id == plugin_id)
        .ok_or_else(|| format!("插件不存在: {plugin_id}"))?;

    // 优先查找用户插件目录（第三方安装）
    let user_dir = PluginManager::user_plugins_dir().join(&plugin_id);
    if user_dir.exists() {
        return Ok(user_dir.to_string_lossy().to_string());
    }

    // 内置目录也可能包含 HTML 第三方插件（main 非 .vue），返回其资源路径
    let builtin_dir = PluginManager::builtin_plugins_dir().join(&plugin_id);
    if builtin_dir.exists() {
        return Ok(builtin_dir.to_string_lossy().to_string());
    }

    // 纯 .vue 内置插件无需外部资源路径
    if PluginManager::is_builtin(&plugin.manifest) {
        return Err("内置插件无需外部资源路径".into());
    }

    Err(format!("插件目录不存在: {plugin_id}"))
}

/// 匹配所有符合条件的内容（返回全部匹配结果 — 用于超级面板、文件拖入等场景）
///
/// # 参数
/// - `text`: 待匹配文本
///
/// # 返回值
/// 所有匹配结果列表
#[tauri::command]
pub async fn match_content_all(text: String) -> Vec<ContentMatchResult> {
    tokio::task::spawn_blocking(move || {
        let pm = get_plugin_manager();
        let pm = pm.lock().expect("插件管理器锁被污染");
        pm.match_content_all(&text)
    })
    .await
    .unwrap_or_default()
}

/// 匹配文件列表（files 类型匹配 — 用于文件拖入搜索框触发）
///
/// # 参数
/// - `paths`: 文件路径列表
///
/// # 返回值
/// 所有匹配的插件功能
#[tauri::command]
pub fn match_files(paths: Vec<String>) -> Vec<ContentMatchResult> {
    let pm = get_plugin_manager();
    let pm = pm.lock().expect("插件管理器锁被污染");
    pm.match_files(&paths)
}

/// 匹配图片（img 类型匹配 — 用于剪贴板图片粘贴触发）
///
/// # 返回值
/// 所有声明了 img 类型匹配的插件功能
#[tauri::command]
pub fn match_image() -> Vec<ContentMatchResult> {
    let pm = get_plugin_manager();
    let pm = pm.lock().expect("插件管理器锁被污染");
    pm.match_image()
}

/// 匹配当前活动窗口（window 类型匹配）
///
/// # 返回值
/// 所有匹配当前窗口的插件功能
#[tauri::command]
pub fn match_active_window() -> Vec<ContentMatchResult> {
    let window_info = match crate::services::window_detector::get_active_window() {
        Ok(info) => info,
        Err(e) => {
            log::warn!("获取活动窗口失败: {e}");
            return Vec::new();
        }
    };
    let pm = get_plugin_manager();
    let pm = pm.lock().expect("插件管理器锁被污染");
    pm.match_window(&window_info)
}

/// 获取当前活动窗口信息
///
/// # 返回值
/// 活动窗口信息（应用名、Bundle ID、窗口标题）
#[tauri::command]
pub fn get_active_window_info() -> Result<ActiveWindowInfo, String> {
    crate::services::window_detector::get_active_window()
}

/// 获取选中文本（通过模拟 Cmd+C 并读取剪贴板）
///
/// # 返回值
/// 选中的文本内容
#[tauri::command]
pub fn get_selected_text() -> Result<String, String> {
    crate::services::window_detector::get_selected_text()
}

/// 注册后台任务
///
/// # 参数
/// - `plugin_id`: 插件 ID
/// - `task_name`: 任务名称
/// - `interval_ms`: 执行间隔（毫秒）
/// - `command`: 关联命令
#[tauri::command]
pub fn register_background_task(
    plugin_id: String,
    task_name: String,
    interval_ms: u64,
    command: String,
) -> Result<(), String> {
    let mgr = crate::services::background_worker::get_worker_manager();
    let mut mgr = mgr.lock().map_err(|e| e.to_string())?;
    mgr.register_task(&plugin_id, &task_name, interval_ms, &command)
}

/// 启动指定插件的后台任务
#[tauri::command]
pub fn start_background_tasks(plugin_id: String) -> Result<(), String> {
    let mgr = crate::services::background_worker::get_worker_manager();
    let mut mgr = mgr.lock().map_err(|e| e.to_string())?;
    mgr.start_plugin_tasks(&plugin_id);
    Ok(())
}

/// 停止指定插件的后台任务
#[tauri::command]
pub fn stop_background_tasks(plugin_id: String) -> Result<(), String> {
    let mgr = crate::services::background_worker::get_worker_manager();
    let mut mgr = mgr.lock().map_err(|e| e.to_string())?;
    mgr.stop_plugin_tasks(&plugin_id);
    Ok(())
}

/// 获取所有后台任务列表
#[tauri::command]
pub fn list_background_tasks() -> Vec<BackgroundTaskInfo> {
    let mgr = crate::services::background_worker::get_worker_manager();
    let mgr = mgr.lock().expect("后台任务管理器锁被污染");
    mgr.list_tasks()
}

/// 递归复制目录
///
/// # 参数
/// - `src`: 源目录
/// - `dst`: 目标目录
///
/// # 返回值
/// 复制成功 Ok(())，失败返回 IO 错误
fn copy_dir_recursive(src: &std::path::Path, dst: &std::path::Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let src_path = entry.path();
        let dst_path = dst.join(entry.file_name());
        if src_path.is_dir() {
            copy_dir_recursive(&src_path, &dst_path)?;
        } else {
            std::fs::copy(&src_path, &dst_path)?;
        }
    }
    Ok(())
}
