// @author ixxxxoooo
//! 窗口管理 — launcher 的显示/隐藏、跟随鼠标所在显示器、几何位置持久化

use crate::services;
use crate::services::shortcut_service;
use crate::storage::database;
use tauri::{Emitter, Manager};

/// 隐藏 launcher 并通知前端（用于自动清空搜索框等）
pub(crate) fn hide_launcher_window(window: &tauri::WebviewWindow) {
    save_window_geometry(window);
    let _ = window.hide();
    services::force_keyboard::restore_on_launcher_hide();
    let _ = window.emit("fasty:window-hidden", ());
}

/// 切换 launcher 窗口显示/隐藏
pub(crate) fn toggle_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("launcher") {
        if window.is_visible().unwrap_or(false) {
            hide_launcher_window(&window);
        } else {
            show_window(app);
        }
    }
}

/// 显示 launcher 窗口（跟随鼠标所在显示器；同屏可保留上次位置）
///
/// 与 open_plugin 路径一致：异步等待前端首帧就绪后再显示，
/// 消除冷启动「先白屏后内容」的闪烁（WebView 首帧合成完成前不 show）。
pub(crate) fn show_window(app: &tauri::AppHandle) {
    if app.get_webview_window("launcher").is_some() {
        let app_clone = app.clone();
        std::thread::spawn(move || {
            // 前端 notify_launcher_ui_ready 就绪信号；最多等 80ms 兜底避免卡死
            shortcut_service::wait_for_launcher_ui_ready(80);
            if let Some(w) = app_clone.get_webview_window("launcher") {
                restore_and_show(&w);
            }
        });
    }
}

/// 判断物理坐标点是否落在显示器矩形内（半开区间 [x, x+w) × [y, y+h)）
pub(crate) fn point_in_monitor(px: i32, py: i32, mon_x: i32, mon_y: i32, mon_w: u32, mon_h: u32) -> bool {
    px >= mon_x
        && py >= mon_y
        && px < mon_x.saturating_add(mon_w as i32)
        && py < mon_y.saturating_add(mon_h as i32)
}

/// 计算 launcher 在目标显示器上的物理像素位置
///
/// - 保存位置已在目标显示器上 → 沿用（保留用户拖动习惯）
/// - 否则 → 在该显示器居中
fn calc_launcher_position(
    mon_x: i32,
    mon_y: i32,
    mon_w: u32,
    mon_h: u32,
    win_w: u32,
    win_h: u32,
    saved: Option<(i32, i32)>,
) -> (i32, i32) {
    if let Some((sx, sy)) = saved {
        if point_in_monitor(sx, sy, mon_x, mon_y, mon_w, mon_h) {
            return (sx, sy);
        }
    }
    let x = mon_x + (mon_w as i32 - win_w as i32) / 2;
    let y = mon_y + (mon_h as i32 - win_h as i32) / 2;
    (x, y)
}

/// 将窗口放到鼠标当前所在的显示器上
///
/// 多屏下唤醒时跟随光标所在屏；同屏则尽量恢复上次拖动位置。
fn position_on_cursor_monitor(window: &tauri::WebviewWindow) {
    use services::settings_service::get_setting;

    let saved = match (
        get_setting("window_x").and_then(|v| v.parse::<i32>().ok()),
        get_setting("window_y").and_then(|v| v.parse::<i32>().ok()),
    ) {
        (Some(x), Some(y)) => Some((x, y)),
        _ => None,
    };

    let win_size = window.outer_size().unwrap_or(tauri::PhysicalSize {
        width: 780,
        height: 560,
    });

    let monitors = match window.available_monitors() {
        Ok(list) if !list.is_empty() => list,
        _ => {
            // 拿不到显示器列表时回退：有保存位置则用，否则系统居中
            if let Some((x, y)) = saved {
                let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
                    x,
                    y,
                }));
            } else {
                let _ = window.center();
            }
            return;
        }
    };

    // 优先用光标所在屏；失败则主屏 / 第一块屏
    let target = window
        .cursor_position()
        .ok()
        .and_then(|cursor| {
            monitors.iter().find(|m| {
                let p = m.position();
                let s = m.size();
                point_in_monitor(
                    cursor.x.round() as i32,
                    cursor.y.round() as i32,
                    p.x,
                    p.y,
                    s.width,
                    s.height,
                )
            })
        })
        .or_else(|| {
            window
                .primary_monitor()
                .ok()
                .flatten()
                .and_then(|primary| {
                    let name = primary.name();
                    monitors
                        .iter()
                        .find(|m| m.name() == name)
                        .or(monitors.first())
                })
        })
        .or(monitors.first());

    let Some(monitor) = target else {
        let _ = window.center();
        return;
    };

    let mon_pos = monitor.position();
    let mon_size = monitor.size();
    let (x, y) = calc_launcher_position(
        mon_pos.x,
        mon_pos.y,
        mon_size.width,
        mon_size.height,
        win_size.width,
        win_size.height,
        saved,
    );

    let _ = window.set_position(tauri::Position::Physical(tauri::PhysicalPosition { x, y }));
}

/// 恢复窗口并显示（跟随鼠标所在显示器；同屏保留上次位置）
pub(crate) fn restore_and_show(window: &tauri::WebviewWindow) {
    // 仅在高度偏离标准值时才 resize，避免每次唤醒强制 set_size 造成闪白
    let scale = window.scale_factor().unwrap_or(1.0);
    let cur = window.outer_size().unwrap_or(tauri::PhysicalSize {
        width: 780,
        height: 560,
    });
    let logical_w = ((cur.width as f64) / scale).max(580.0);
    let logical_h = (cur.height as f64) / scale;
    let target_h: f64 = 560.0;

    if (logical_h - target_h).abs() > 2.0 {
        let _ = window.set_size(tauri::Size::Logical(tauri::LogicalSize {
            width: logical_w,
            height: target_h,
        }));
    }

    position_on_cursor_monitor(window);

    let _ = window.show();
    let _ = window.set_focus();
    // 必须在 show/focus 之后切换：WKWebView 获焦前切输入法会被文档输入源盖回
    services::force_keyboard::apply_on_launcher_show();
    let _ = window.emit("fasty:window-shown", ());
}

/// 窗口 geometry 防抖保存：收集位置/尺寸后异步写入数据库
/// 仅针对 launcher 主窗口保存，防止分离插件或截图等独立窗口覆盖主窗口几何数据
fn save_window_geometry(window: &tauri::WebviewWindow) {
    if window.label() != "launcher" {
        return;
    }

    let pos = window.outer_position().ok();
    let size = window.outer_size().ok();

    // 异步写入，不阻塞当前线程
    std::thread::spawn(move || {
        let sql = "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?1, ?2, CURRENT_TIMESTAMP)";
        let mut ops: Vec<(String, String)> = Vec::with_capacity(4);
        if let Some(p) = pos {
            ops.push(("window_x".into(), p.x.to_string()));
            ops.push(("window_y".into(), p.y.to_string()));
        }
        if let Some(s) = size {
            ops.push(("window_width".into(), s.width.to_string()));
            ops.push(("window_height".into(), s.height.to_string()));
        }
        if !ops.is_empty() {
            let batch: Vec<(&str, Vec<&dyn rusqlite::ToSql>)> = ops
                .iter()
                .map(|(k, v)| (sql, vec![k as &dyn rusqlite::ToSql, v as &dyn rusqlite::ToSql]))
                .collect();
            let batch_refs: Vec<(&str, &[&dyn rusqlite::ToSql])> = batch
                .iter()
                .map(|(s, p)| (*s, p.as_slice()))
                .collect();
            let _ = database::execute_batch_ops(&batch_refs);
        }
    });
}

// ───────────────────────────── Tauri 命令 ──────────────────────────────

/// 隐藏当前窗口（前端 ESC 调用），同时保存窗口位置/尺寸
#[tauri::command]
pub fn hide_window(window: tauri::WebviewWindow) {
    if window.label() == "launcher" {
        hide_launcher_window(&window);
        return;
    }
    let _ = window.hide();
}

#[cfg(test)]
mod tests {
    use super::{calc_launcher_position, point_in_monitor};

    #[test]
    fn test_point_in_monitor_bounds() {
        // 主屏 1920x1080 @ (0,0)
        assert!(point_in_monitor(0, 0, 0, 0, 1920, 1080));
        assert!(point_in_monitor(1919, 1079, 0, 0, 1920, 1080));
        assert!(!point_in_monitor(1920, 0, 0, 0, 1920, 1080));
        assert!(!point_in_monitor(-1, 100, 0, 0, 1920, 1080));
        // 副屏在右侧
        assert!(point_in_monitor(2000, 100, 1920, 0, 1920, 1080));
        assert!(!point_in_monitor(100, 100, 1920, 0, 1920, 1080));
    }

    #[test]
    fn test_calc_launcher_position_same_monitor_keeps_saved() {
        let (x, y) = calc_launcher_position(0, 0, 1920, 1080, 780, 560, Some((100, 200)));
        assert_eq!((x, y), (100, 200));
    }

    #[test]
    fn test_calc_launcher_position_other_monitor_centers() {
        // 保存位置在主屏，目标是副屏 → 副屏居中
        let (x, y) = calc_launcher_position(1920, 0, 1920, 1080, 780, 560, Some((100, 200)));
        assert_eq!(x, 1920 + (1920 - 780) / 2);
        assert_eq!(y, 0 + (1080 - 560) / 2);
    }

    #[test]
    fn test_calc_launcher_position_no_saved_centers() {
        let (x, y) = calc_launcher_position(0, 0, 1920, 1080, 780, 560, None);
        assert_eq!((x, y), ((1920 - 780) / 2, (1080 - 560) / 2));
    }
}
