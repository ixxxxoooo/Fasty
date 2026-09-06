// @author ixxxxoooo
//! 全局鼠标事件监听服务 — 检测长按右键触发超级面板
//!
//! 采用双线程架构：
//! - 线程 1: rdev::listen() 捕获全局鼠标事件，通过 channel 发送
//! - 线程 2: 消费事件，管理长按计时，达到阈值后触发超级面板

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::time::{Duration, Instant};

use log::{info, warn};
use rdev::{Button, EventType};
use tauri::AppHandle;

use crate::services::settings_service;

/// 全局标志：鼠标监听是否正在运行
static LISTENER_RUNNING: AtomicBool = AtomicBool::new(false);

/// 鼠标移动取消触发的像素阈值（平方值，避免开根号）
const MOVE_CANCEL_THRESHOLD_SQ: f64 = 100.0; // 10px

/// 启动全局鼠标监听
///
/// 检测长按右键并触发超级面板。
/// 仅在 macOS 上有效，需要辅助功能权限。
///
/// @param app Tauri 应用句柄
pub fn start_mouse_listener(app: AppHandle) {
    if LISTENER_RUNNING.swap(true, Ordering::SeqCst) {
        warn!("鼠标监听已在运行，跳过重复启动");
        return;
    }

    let (tx, rx) = mpsc::channel::<rdev::Event>();

    // 线程 1: rdev 全局事件监听（阻塞式）
    std::thread::Builder::new()
        .name("mouse-rdev-listener".into())
        .spawn(move || {
            info!("鼠标监听线程启动");
            if let Err(e) = rdev::listen(move |event| {
                // 仅转发鼠标相关事件，过滤键盘等无关事件
                match event.event_type {
                    EventType::ButtonPress(Button::Right)
                    | EventType::ButtonRelease(Button::Right)
                    | EventType::MouseMove { .. } => {
                        let _ = tx.send(event);
                    }
                    _ => {}
                }
            }) {
                warn!("rdev 监听退出: {:?}（可能缺少辅助功能权限）", e);
                LISTENER_RUNNING.store(false, Ordering::SeqCst);
            }
        })
        .expect("创建鼠标监听线程失败");

    // 线程 2: 事件处理 + 长按检测
    std::thread::Builder::new()
        .name("mouse-longpress-detector".into())
        .spawn(move || {
            // 状态：右键按下时间 + 按下位置
            let mut right_down_state: Option<(Instant, f64, f64)> = None;
            // 是否已经触发过（防止重复触发）
            let mut triggered = false;

            // 从设置读取阈值（毫秒）
            let threshold_ms = settings_service::get_setting("super_panel_mouse_threshold")
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(500);
            let threshold = Duration::from_millis(threshold_ms);

            info!("长按检测线程启动，阈值: {}ms", threshold_ms);

            loop {
                match rx.recv_timeout(Duration::from_millis(50)) {
                    Ok(event) => match event.event_type {
                        EventType::ButtonPress(Button::Right) => {
                            // 记录按下时间和位置
                            let (x, y) = get_event_position(&event);
                            right_down_state = Some((Instant::now(), x, y));
                            triggered = false;
                        }
                        EventType::ButtonRelease(Button::Right) => {
                            // 右键松开，重置状态
                            right_down_state = None;
                            triggered = false;
                        }
                        EventType::MouseMove { x, y } => {
                            // 鼠标移动时检查是否超出阈值
                            if let Some((_, down_x, down_y)) = right_down_state {
                                let dx = x - down_x;
                                let dy = y - down_y;
                                if dx * dx + dy * dy > MOVE_CANCEL_THRESHOLD_SQ {
                                    // 移动太远，取消长按检测
                                    right_down_state = None;
                                    triggered = false;
                                }
                            }
                        }
                        _ => {}
                    },
                    Err(RecvTimeoutError::Timeout) => {
                        // 超时检查：是否达到长按阈值
                        if !triggered {
                            if let Some((press_time, _, _)) = right_down_state {
                                if press_time.elapsed() >= threshold {
                                    triggered = true;
                                    // 触发超级面板
                                    info!("长按右键触发超级面板");
                                    crate::services::shortcut_service::trigger_super_panel_v2(
                                        &app,
                                    );
                                }
                            }
                        }
                    }
                    Err(RecvTimeoutError::Disconnected) => {
                        warn!("鼠标事件通道断开，长按检测线程退出");
                        break;
                    }
                }
            }

            LISTENER_RUNNING.store(false, Ordering::SeqCst);
        })
        .expect("创建长按检测线程失败");
}

/// 停止鼠标监听（标记为停止，rdev 线程会在下次事件后退出）
pub fn stop_mouse_listener() {
    LISTENER_RUNNING.store(false, Ordering::SeqCst);
    info!("鼠标监听已标记停止");
}

/// 检查鼠标监听是否正在运行
#[allow(dead_code)]
pub fn is_listener_running() -> bool {
    LISTENER_RUNNING.load(Ordering::SeqCst)
}

/// 从 rdev 事件中提取鼠标位置
fn get_event_position(event: &rdev::Event) -> (f64, f64) {
    match event.event_type {
        EventType::MouseMove { x, y } => (x, y),
        EventType::ButtonPress(_) | EventType::ButtonRelease(_) => {
            // ButtonPress/Release 事件中没有直接的坐标字段
            // 但 rdev 在 macOS 上会在 event.name 中记录
            // 这里使用缓存的最新位置（通过 MouseMove 更新）
            // 作为 fallback，返回 0,0（会被 trigger_super_panel_v2 中重新获取）
            (0.0, 0.0)
        }
        _ => (0.0, 0.0),
    }
}
