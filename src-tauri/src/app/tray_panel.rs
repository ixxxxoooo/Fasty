// @author ixxxxoooo
//! 托盘信息面板 — 点击菜单栏图标弹出的浮层（搜索 / 常用工具 / 最近复制 / 快捷开关）
//!
//! 仅在设置项 `tray_style = panel` 时启用；右键仍弹出原生经典菜单。
//! 窗口行为：无边框透明、置顶、失焦自动隐藏；锚定在托盘图标正下方。

use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Listener, Manager, WebviewUrl, WebviewWindowBuilder};

/// 面板窗口标签与路由
const PANEL_LABEL: &str = "tray-panel";
const PANEL_ROUTE: &str = "/#/tray-panel";
/// 面板逻辑尺寸
const PANEL_WIDTH: f64 = 360.0;
const PANEL_HEIGHT: f64 = 580.0;
/// 面板与菜单栏之间的间距、与屏幕边缘的最小留白（逻辑点）
const PANEL_GAP: f64 = 6.0;
const SCREEN_MARGIN: f64 = 8.0;
/// 失焦隐藏后，同一次点击的 mouse-up 不应立刻把面板重新打开（毫秒）
const REOPEN_GUARD_MS: u64 = 300;
/// 前端面板操作事件名（载荷为动作字符串）
const PANEL_ACTION_EVENT: &str = "tray-panel-action";

/// 上次因失焦而隐藏的时间戳（毫秒）
static LAST_BLUR_HIDE_MS: AtomicU64 = AtomicU64::new(0);

/// 当前时间毫秒
fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

/// 是否启用信息面板样式
pub(super) fn panel_enabled() -> bool {
    crate::services::settings_service::get_setting("tray_style").as_deref() == Some("panel")
}

/// 计算面板左上角逻辑坐标：水平居中于托盘图标，并限制在屏幕内
///
/// @param icon_x 托盘图标左边缘（逻辑点）
/// @param icon_w 托盘图标宽度（逻辑点）
/// @param icon_bottom 托盘图标下边缘（逻辑点）
/// @param screen_w 目标屏幕宽度（逻辑点）
fn calc_panel_origin(icon_x: f64, icon_w: f64, icon_bottom: f64, screen_w: f64) -> (f64, f64) {
    let centered = icon_x + icon_w / 2.0 - PANEL_WIDTH / 2.0;
    let max_x = (screen_w - PANEL_WIDTH - SCREEN_MARGIN).max(SCREEN_MARGIN);
    (centered.clamp(SCREEN_MARGIN, max_x), icon_bottom + PANEL_GAP)
}

/// 切换面板显示（锚点为托盘图标的物理像素矩形 x, y, w, h）
pub(super) fn toggle_panel(app: &AppHandle, anchor: (f64, f64, f64, f64)) {
    if let Some(win) = app.get_webview_window(PANEL_LABEL) {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
            return;
        }
    }
    // 刚被这次点击的 mouse-down 失焦隐藏，忽略随后的 mouse-up
    if now_ms().saturating_sub(LAST_BLUR_HIDE_MS.load(Ordering::SeqCst)) < REOPEN_GUARD_MS {
        return;
    }

    let scale = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| m.scale_factor())
        .unwrap_or(2.0);
    let screen_w = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| m.size().width as f64 / m.scale_factor())
        .unwrap_or(1440.0);
    let (ax, ay, aw, ah) = anchor;
    let (x, y) = calc_panel_origin(ax / scale, aw / scale, (ay + ah) / scale, screen_w);

    if let Some(win) = app.get_webview_window(PANEL_LABEL) {
        let _ = win.set_position(tauri::LogicalPosition::new(x, y));
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }
    create_panel(app, x, y);
}

/// 首次创建面板窗口
fn create_panel(app: &AppHandle, x: f64, y: f64) {
    let mut builder = WebviewWindowBuilder::new(app, PANEL_LABEL, WebviewUrl::App(PANEL_ROUTE.into()))
        .title("Fasty Tray")
        .inner_size(PANEL_WIDTH, PANEL_HEIGHT)
        .position(x, y)
        .decorations(false)
        .transparent(true)
        .resizable(false)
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
            radius: Some(14.0),
            color: None,
        });
    }

    match builder.build() {
        Ok(win) => {
            let w = win.clone();
            win.on_window_event(move |event| {
                if let tauri::WindowEvent::Focused(false) = event {
                    LAST_BLUR_HIDE_MS.store(now_ms(), Ordering::SeqCst);
                    let _ = w.hide();
                }
            });
        }
        Err(e) => log::error!("创建托盘信息面板失败: {e}"),
    }
}

/// 隐藏面板
fn hide_panel(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(PANEL_LABEL) {
        let _ = win.hide();
    }
}

/// 监听前端面板动作，转交给托盘菜单处理逻辑（与经典菜单行为保持一致）
pub(super) fn listen_panel_actions<F>(app: &AppHandle, handler: F)
where
    F: Fn(&AppHandle, &str) + Send + Sync + 'static,
{
    let handle = app.clone();
    app.listen(PANEL_ACTION_EVENT, move |event| {
        let action = serde_json::from_str::<String>(event.payload()).unwrap_or_default();
        if action.is_empty() {
            log::warn!("托盘面板收到无效动作: {}", event.payload());
            return;
        }
        // 开关类动作保持面板打开，其余动作先收起面板
        if !matches!(action.as_str(), "pause-clipboard" | "dark-mode") {
            hide_panel(&handle);
        }
        handler(&handle, &action);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origin_is_centered_under_icon() {
        let (x, y) = calc_panel_origin(800.0, 24.0, 24.0, 1440.0);
        assert!((x - (812.0 - PANEL_WIDTH / 2.0)).abs() < f64::EPSILON);
        assert!((y - (24.0 + PANEL_GAP)).abs() < f64::EPSILON);
    }

    #[test]
    fn origin_is_clamped_to_screen() {
        let (left, _) = calc_panel_origin(0.0, 24.0, 24.0, 1440.0);
        assert!((left - SCREEN_MARGIN).abs() < f64::EPSILON);
        let (right, _) = calc_panel_origin(1430.0, 24.0, 24.0, 1440.0);
        assert!((right - (1440.0 - PANEL_WIDTH - SCREEN_MARGIN)).abs() < f64::EPSILON);
    }
}
