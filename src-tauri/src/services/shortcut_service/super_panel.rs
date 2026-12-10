// @author ixxxxoooo
//! 超级面板 — 选中文本后的浮动面板：触发、光标/屏幕几何计算、窗口显示与预热

use super::*;

/// 超级面板总开关是否开启（默认开启）
pub fn is_super_panel_enabled() -> bool {
    settings_service::get_setting("super_panel_enabled")
        .map(|v| v != "false")
        .unwrap_or(true)
}

/// 设置超级面板总开关
///
/// 关闭：注销全局快捷键并停止鼠标监听，释放系统按键；
/// 开启：按各触发方式的独立设置恢复快捷键与鼠标监听。
pub fn set_super_panel_enabled(app: &AppHandle, enabled: bool) {
    settings_service::set_setting("super_panel_enabled", if enabled { "true" } else { "false" });
    let shortcut = get_super_panel_shortcut();
    if enabled {
        if !shortcut.is_empty() {
            if let Err(e) = register_shortcut(app, &shortcut, ShortcutOwner::SuperPanel) {
                log::error!("恢复超级面板快捷键失败 {shortcut}: {e}");
            }
        }
        let flag = |key: &str, default: bool| {
            settings_service::get_setting(key)
                .map(|v| v == "true")
                .unwrap_or(default)
        };
        if flag("super_panel_mouse_enabled", false) || flag("super_panel_middle_click_enabled", true)
        {
            crate::services::mouse_listener::start_mouse_listener(app.clone());
        }
    } else {
        if !shortcut.is_empty() {
            unregister_shortcut(app, &shortcut);
        }
        crate::services::mouse_listener::stop_mouse_listener();
    }
}

/// 触发超级面板（旧版 — 在 launcher 窗口内显示 overlay）
///
/// 保留兼容性，实际转发到 v2 版本
pub(super) fn trigger_super_panel(app: &AppHandle) {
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
    // 总开关关闭时，任何触发方式（快捷键 / 长按 / 中键）都不响应
    if !is_super_panel_enabled() {
        log::debug!("超级面板已关闭，忽略触发");
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        // ── 后台线程：数据采集（可能阻塞，不能放主线程） ──

        // 1. 获取鼠标位置（在任何操作之前获取，确保准确）
        let cursor_pos = get_cursor_position_native();

        // 2. 获取当前活动窗口信息（在模拟 Cmd+C 前获取，因为 Fasty 窗口弹出后会改变焦点）
        let window_info = crate::services::window_detector::get_active_window().ok();

        // 3. 获取选中文本或 Finder 选中文件
        let is_finder = window_info
            .as_ref()
            .map(|w| w.app_name == "Finder")
            .unwrap_or(false);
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
        let pm = pm.lock_or_recover();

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
            vec![
                crate::services::smart_preview::SmartPreview::FinderSelection {
                    count: finder_files.len(),
                    paths: finder_files.clone(),
                    summary: format!("已在访达中选中 {} 个文件/文件夹", finder_files.len()),
                },
            ]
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
            let (_adj_x, _adj_y, dir_x, dir_y, applied_h) =
                show_super_panel_window(&app_main, target_x, target_y);

            // 发送数据事件，将选区、匹配项及弹出方向与真实高度传递给前端
            let _ = app_main.emit(
                "super-panel-show-v2",
                serde_json::json!({
                    "selectedText": selected,
                    "windowInfo": window_info,
                    "matches": results,
                    "previews": previews,
                    "cursorPosition": { "x": target_x, "y": target_y },
                    "direction": { "x": dir_x, "y": dir_y },
                    "initialHeight": applied_h,
                }),
            );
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
                let elapsed = now.saturating_sub(
                    SUPER_PANEL_LAST_SHOWN.load(std::sync::atomic::Ordering::SeqCst),
                );
                if elapsed < 650 {
                    log::info!(
                        "超级面板显示后处于保护期 ({}ms < 650ms)，忽略失焦，自动重新聚焦",
                        elapsed
                    );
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
            width: if rect.size.width > 0.0 {
                rect.size.width
            } else {
                1920.0
            },
            height: if rect.size.height > 0.0 {
                rect.size.height
            } else {
                1080.0
            },
        }]
    }
}

/// 根据全局光标坐标定位其所属的显示器
pub fn find_screen_for_cursor(
    screens: &[ScreenBounds],
    cursor_x: f64,
    cursor_y: f64,
) -> ScreenBounds {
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

        dist_a
            .partial_cmp(&dist_b)
            .unwrap_or(std::cmp::Ordering::Equal)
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
    const OFFSET: f64 = 6.0; // 距离光标 6px，严格满足 <=10px 业界标准且避免遮挡指针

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
fn show_super_panel_window(
    app: &AppHandle,
    x: f64,
    y: f64,
) -> (f64, f64, &'static str, &'static str, f64) {
    use tauri::WebviewUrl;
    use tauri::WebviewWindowBuilder;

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
    let (adj_x, adj_y, dir_x, dir_y) =
        calc_super_panel_position(&screen, x, y, panel_width, panel_height);

    mark_super_panel_shown();

    if let Some(win) = app.get_webview_window("super-panel") {
        // 复用已有窗口：仅平滑重置位置并展示，切勿强制重设尺寸或 eval，避免屏幕闪烁与抖动
        let _ = win.set_position(tauri::LogicalPosition::new(adj_x, adj_y));
        let _ = win.show();
        let _ = win.set_focus();
    } else {
        // 首次创建超级面板窗口
        let mut builder =
            WebviewWindowBuilder::new(app, "super-panel", WebviewUrl::App("/#/super-panel".into()))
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
                crate::app::window::show_window(app);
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

    let mut builder =
        WebviewWindowBuilder::new(app, "super-panel", WebviewUrl::App("/#/super-panel".into()))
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
    fn test_find_screen_for_cursor_multi_monitor() {
        let screens = vec![
            ScreenBounds {
                x: -1920.0,
                y: 0.0,
                width: 1920.0,
                height: 1080.0,
            }, // 左侧副屏
            ScreenBounds {
                x: 0.0,
                y: 0.0,
                width: 1920.0,
                height: 1080.0,
            }, // 主屏
            ScreenBounds {
                x: 1920.0,
                y: 0.0,
                width: 1920.0,
                height: 1080.0,
            }, // 右侧副屏
            ScreenBounds {
                x: 0.0,
                y: -1080.0,
                width: 1920.0,
                height: 1080.0,
            }, // 上方副屏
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
        let screen = ScreenBounds {
            x: 0.0,
            y: 0.0,
            width: 1920.0,
            height: 1080.0,
        };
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
        let screen = ScreenBounds {
            x: 0.0,
            y: 0.0,
            width: 1920.0,
            height: 1080.0,
        };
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
        let screen = ScreenBounds {
            x: 0.0,
            y: 0.0,
            width: 1920.0,
            height: 1080.0,
        };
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
        let screen = ScreenBounds {
            x: 0.0,
            y: 0.0,
            width: 1920.0,
            height: 1080.0,
        };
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
        let screen = ScreenBounds {
            x: -1920.0,
            y: 0.0,
            width: 1920.0,
            height: 1080.0,
        };

        // 位于左侧副屏中央
        let (x, y, dir_x, dir_y) = calc_super_panel_position(&screen, -1000.0, 300.0, 390.0, 320.0);
        assert_eq!(x, -994.0);
        assert_eq!(y, 306.0);
        assert_eq!(dir_x, "right");
        assert_eq!(dir_y, "down");
        // 绝不溢出到主屏
        assert!(x < 0.0);

        // 位于左侧副屏右下角（靠近主屏分界线与底边）：应向左、向上反转展开
        let (rx, ry, rdir_x, rdir_y) =
            calc_super_panel_position(&screen, -50.0, 1000.0, 390.0, 320.0);
        assert_eq!(rx, -50.0 - 390.0 - 6.0); // -446.0
        assert_eq!(ry, 1000.0 - 320.0 - 6.0); // 674.0
        assert_eq!(rdir_x, "left");
        assert_eq!(rdir_y, "up");
        assert!(rx >= screen.x + 8.0 && rx + 390.0 <= screen.x + screen.width - 8.0);
    }
}
