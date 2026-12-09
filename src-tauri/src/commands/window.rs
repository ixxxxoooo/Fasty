// @author ixxxxoooo
//! 窗口管理 API — 提供给插件的窗口操作能力

use crate::error::AppResult;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

/// 显示主窗口（launcher）
#[tauri::command]
pub fn show_main_window(app: AppHandle) -> AppResult<()> {
    let win = app
        .get_webview_window("launcher")
        .ok_or("找不到主窗口")?;
    win.show().map_err(|e| format!("显示主窗口失败: {e}"))?;
    win.set_focus().map_err(|e| format!("聚焦主窗口失败: {e}"))?;
    // show/focus 后再切，避免被 WebView 文档输入源盖掉
    crate::services::force_keyboard::apply_on_launcher_show();
    let _ = win.emit("fasty:window-shown", ());
    Ok(())
}

/// 设置当前窗口大小
///
/// @param width 宽度（逻辑像素）
/// @param height 高度（逻辑像素）
#[tauri::command]
pub fn set_window_size(
    window: tauri::WebviewWindow,
    width: f64,
    height: f64,
) -> AppResult<()> {
    Ok(window
        .set_size(tauri::Size::Logical(tauri::LogicalSize { width, height }))
        .map_err(|e| format!("设置窗口大小失败: {e}"))?)
}

/// 设置窗口置顶
///
/// @param flag 是否置顶
#[tauri::command]
pub fn set_window_always_on_top(
    window: tauri::WebviewWindow,
    flag: bool,
) -> AppResult<()> {
    Ok(window
        .set_always_on_top(flag)
        .map_err(|e| format!("设置置顶失败: {e}"))?)
}

/// 窗口类型
#[derive(Debug, Serialize, Deserialize)]
pub struct WindowTypeInfo {
    /// main / plugin / detach
    pub window_type: String,
    /// 窗口标签
    pub label: String,
}

/// 获取当前窗口类型
#[tauri::command]
pub fn get_window_type(window: tauri::WebviewWindow) -> WindowTypeInfo {
    let label = window.label().to_string();
    let window_type = if label == "launcher" {
        "main"
    } else if label.starts_with("plugin-") {
        "detach"
    } else {
        "plugin"
    };
    WindowTypeInfo {
        window_type: window_type.to_string(),
        label,
    }
}

/// 文件选择对话框选项
#[derive(Debug, Deserialize)]
pub struct OpenDialogOptions {
    /// 对话框标题
    pub title: Option<String>,
    /// 默认路径
    pub default_path: Option<String>,
    /// 过滤器 [{ name, extensions }]
    pub filters: Option<Vec<DialogFilter>>,
    /// 是否允许选择多个文件
    pub multiple: Option<bool>,
    /// 是否允许选择目录
    pub directory: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct DialogFilter {
    pub name: String,
    pub extensions: Vec<String>,
}

/// 弹出文件选择对话框
///
/// @param options 对话框选项
/// @returns 选择的文件路径数组，用户取消返回空数组
#[tauri::command]
pub fn show_open_dialog(options: OpenDialogOptions) -> Vec<String> {
    let mut dialog = rfd::FileDialog::new();

    if let Some(title) = &options.title {
        dialog = dialog.set_title(title);
    }
    if let Some(path) = &options.default_path {
        dialog = dialog.set_directory(path);
    }
    if let Some(filters) = &options.filters {
        for f in filters {
            let exts: Vec<&str> = f.extensions.iter().map(|s| s.as_str()).collect();
            dialog = dialog.add_filter(&f.name, &exts);
        }
    }

    let is_dir = options.directory.unwrap_or(false);
    let is_multi = options.multiple.unwrap_or(false);

    if is_dir {
        if let Some(path) = dialog.pick_folder() {
            vec![path.to_string_lossy().to_string()]
        } else {
            vec![]
        }
    } else if is_multi {
        dialog
            .pick_files()
            .unwrap_or_default()
            .into_iter()
            .map(|p| p.to_string_lossy().to_string())
            .collect()
    } else if let Some(path) = dialog.pick_file() {
        vec![path.to_string_lossy().to_string()]
    } else {
        vec![]
    }
}

/// 文件保存对话框选项
#[derive(Debug, Deserialize)]
pub struct SaveDialogOptions {
    pub title: Option<String>,
    pub default_path: Option<String>,
    pub filters: Option<Vec<DialogFilter>>,
}

/// 弹出文件保存对话框
///
/// @param options 对话框选项
/// @returns 选择的保存路径，用户取消返回 None
#[tauri::command]
pub fn show_save_dialog(options: SaveDialogOptions) -> Option<String> {
    let mut dialog = rfd::FileDialog::new();

    if let Some(title) = &options.title {
        dialog = dialog.set_title(title);
    }
    if let Some(path) = &options.default_path {
        dialog = dialog.set_directory(path);
    }
    if let Some(filters) = &options.filters {
        for f in filters {
            let exts: Vec<&str> = f.extensions.iter().map(|s| s.as_str()).collect();
            dialog = dialog.add_filter(&f.name, &exts);
        }
    }

    dialog
        .save_file()
        .map(|p| p.to_string_lossy().to_string())
}

/// 获取当前是否深色主题
#[tauri::command]
pub fn is_dark_mode(window: tauri::WebviewWindow) -> bool {
    matches!(window.theme(), Ok(tauri::Theme::Dark))
}

/// 从插件拖拽文件到其他窗口（macOS 原生拖拽）
///
/// 验证文件存在性，实际拖拽由前端 HTML5 DnD 实现
#[tauri::command]
pub async fn start_drag(_window: tauri::WebviewWindow, paths: Vec<String>) -> AppResult<()> {
    for path in &paths {
        if !std::path::Path::new(path).exists() {
            return Err(format!("文件不存在: {path}").into());
        }
    }
    Ok(())
}

/// 设置主窗口高度（Launcher 专用）
///
/// # 参数
/// - `height`: 目标逻辑高度
#[tauri::command]
pub fn set_expend_height(window: tauri::WebviewWindow, height: u32) -> AppResult<()> {
    if window.label() != "launcher" {
        return Ok(());
    }
    let scale_factor = window.scale_factor().map_err(|e| e.to_string())?;
    let current_size = window.outer_size().map_err(|e| e.to_string())?;
    let logical_width = (current_size.width as f64) / scale_factor;

    let target_h = (height as f64).max(420.0);
    Ok(window
        .set_size(tauri::Size::Logical(tauri::LogicalSize {
            width: logical_width.max(580.0),
            height: target_h,
        }))
        .map_err(|e| format!("设置窗口高度失败: {e}"))?)
}

/// 前端通知：launcher 当前路由 UI 已完成首帧绘制（供快捷键唤醒等路径等待，消除白闪）
#[tauri::command]
pub fn notify_launcher_ui_ready() {
    crate::services::shortcut_service::mark_launcher_ui_ready();
}

