// @author ixxxxoooo
//! 全局鼠标事件监听服务 — 检测长按右键触发超级面板
//!
//! 使用 Core Graphics 被动事件监听（kCGEventTapOptionListenOnly），
//! 不会干预事件分发，避免与 Tauri 全局快捷键冲突。
//!
//! 架构说明：
//! - 单独线程中创建 CFRunLoop + CGEventTap（被动模式）
//! - 回调中通过 AtomicBool + AtomicU64 记录状态
//! - 另一个定时检测线程读取状态，达到阈值后触发超级面板

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use log::{error, info, warn};
use tauri::AppHandle;

use crate::services::settings_service;

// ── 全局状态标志 ──

/// 鼠标监听是否正在运行
static LISTENER_RUNNING: AtomicBool = AtomicBool::new(false);

/// 右键是否当前处于按下状态
static RIGHT_BUTTON_DOWN: AtomicBool = AtomicBool::new(false);

/// 右键按下时的时间戳（毫秒，UNIX_EPOCH 起算）
static RIGHT_DOWN_TIME_MS: AtomicU64 = AtomicU64::new(0);

/// 右键按下时的鼠标 X 坐标（u64 编码的 f64 位模式）
static RIGHT_DOWN_X: AtomicU64 = AtomicU64::new(0);

/// 右键按下时的鼠标 Y 坐标（u64 编码的 f64 位模式）
static RIGHT_DOWN_Y: AtomicU64 = AtomicU64::new(0);

/// 鼠标移动取消触发的像素阈值（平方值，避免开根号）
const MOVE_CANCEL_THRESHOLD_SQ: f64 = 100.0; // 10px

// ── 辅助函数：f64 ↔ AtomicU64 ──

fn store_f64(atom: &AtomicU64, val: f64) {
    atom.store(val.to_bits(), Ordering::SeqCst);
}

fn load_f64(atom: &AtomicU64) -> f64 {
    f64::from_bits(atom.load(Ordering::SeqCst))
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

/// 启动全局鼠标监听
///
/// 使用 Core Graphics 被动 CGEventTap 监听右键事件，
/// 检测长按后触发超级面板。
///
/// @param app Tauri 应用句柄
pub fn start_mouse_listener(app: AppHandle) {
    if LISTENER_RUNNING.swap(true, Ordering::SeqCst) {
        warn!("鼠标监听已在运行，跳过重复启动");
        return;
    }

    // 线程 1: Core Graphics 被动事件监听
    std::thread::Builder::new()
        .name("mouse-cg-listener".into())
        .spawn(move || {
            info!("鼠标监听线程启动（Core Graphics 被动模式）");
            start_cg_event_tap();
            // 如果 start_cg_event_tap 返回，说明监听失败或被停止
            warn!("Core Graphics 事件监听已退出");
            LISTENER_RUNNING.store(false, Ordering::SeqCst);
        })
        .expect("创建鼠标监听线程失败");

    // 线程 2: 长按检测（轮询原子状态）
    std::thread::Builder::new()
        .name("mouse-longpress-detector".into())
        .spawn(move || {
            let threshold_ms = settings_service::get_setting("super_panel_mouse_threshold")
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(500);

            info!("长按检测线程启动，阈值: {}ms", threshold_ms);

            let mut triggered = false;

            loop {
                if !LISTENER_RUNNING.load(Ordering::SeqCst) {
                    info!("长按检测线程收到停止信号，退出");
                    break;
                }

                std::thread::sleep(Duration::from_millis(50));

                if !RIGHT_BUTTON_DOWN.load(Ordering::SeqCst) {
                    triggered = false;
                    continue;
                }

                if triggered {
                    continue;
                }

                let down_time = RIGHT_DOWN_TIME_MS.load(Ordering::SeqCst);
                let elapsed = now_ms().saturating_sub(down_time);

                if elapsed >= threshold_ms {
                    triggered = true;
                    info!("长按右键触发超级面板（按住 {}ms）", elapsed);
                    crate::services::shortcut_service::trigger_super_panel_v2(&app);
                }
            }
        })
        .expect("创建长按检测线程失败");
}

/// 停止鼠标监听
pub fn stop_mouse_listener() {
    LISTENER_RUNNING.store(false, Ordering::SeqCst);
    info!("鼠标监听已标记停止");
}

/// 检查鼠标监听是否正在运行
#[allow(dead_code)]
pub fn is_listener_running() -> bool {
    LISTENER_RUNNING.load(Ordering::SeqCst)
}

// ── macOS Core Graphics 被动事件监听 ──

/// 使用 Core Graphics 创建被动 CGEventTap 监听鼠标事件
///
/// 关键点：使用 kCGEventTapOptionListenOnly（值 = 1），
/// 这是一个被动监听器，不会干预事件分发链，
/// 与 Tauri 的全局快捷键和其他 CGEventTap 完全兼容。
fn start_cg_event_tap() {
    use std::ffi::c_void;
    use std::ptr;

    // Core Graphics / Core Foundation FFI 常量和类型
    type CGEventTapLocation = u32;
    type CGEventTapPlacement = u32;
    type CGEventTapOptions = u32;
    type CGEventMask = u64;
    type CGEventType = u32;
    type CGEventRef = *mut c_void;
    type CFMachPortRef = *mut c_void;
    type CFRunLoopSourceRef = *mut c_void;
    type CFRunLoopRef = *mut c_void;
    type CFStringRef = *const c_void;

    const K_CG_SESSION_EVENT_TAP: CGEventTapLocation = 1;
    const K_CG_HEAD_INSERT_EVENT_TAP: CGEventTapPlacement = 0;
    // 关键：使用被动监听模式，不干预事件
    const K_CG_EVENT_TAP_OPTION_LISTEN_ONLY: CGEventTapOptions = 1;

    const K_CG_EVENT_RIGHT_MOUSE_DOWN: CGEventType = 3;
    const K_CG_EVENT_RIGHT_MOUSE_UP: CGEventType = 4;
    const K_CG_EVENT_MOUSE_MOVED: CGEventType = 5;
    const K_CG_EVENT_RIGHT_MOUSE_DRAGGED: CGEventType = 7;

    // 事件掩码
    let event_mask: CGEventMask = (1 << K_CG_EVENT_RIGHT_MOUSE_DOWN)
        | (1 << K_CG_EVENT_RIGHT_MOUSE_UP)
        | (1 << K_CG_EVENT_MOUSE_MOVED)
        | (1 << K_CG_EVENT_RIGHT_MOUSE_DRAGGED);

    // Core Graphics / Core Foundation FFI 函数声明
    extern "C" {
        fn CGEventTapCreate(
            tap: CGEventTapLocation,
            place: CGEventTapPlacement,
            options: CGEventTapOptions,
            events_of_interest: CGEventMask,
            callback: extern "C" fn(
                *mut c_void,
                CGEventType,
                CGEventRef,
                *mut c_void,
            ) -> CGEventRef,
            user_info: *mut c_void,
        ) -> CFMachPortRef;

        fn CFMachPortCreateRunLoopSource(
            allocator: *const c_void,
            port: CFMachPortRef,
            order: i64,
        ) -> CFRunLoopSourceRef;

        fn CFRunLoopGetCurrent() -> CFRunLoopRef;
        fn CFRunLoopAddSource(rl: CFRunLoopRef, source: CFRunLoopSourceRef, mode: CFStringRef);
        fn CFRunLoopRun();
        fn CFRelease(cf: *const c_void);

        fn CGEventGetLocation(event: CGEventRef) -> CGPoint;

        // kCFRunLoopCommonModes 是一个全局常量
        static kCFRunLoopCommonModes: CFStringRef;
    }

    #[repr(C)]
    #[derive(Debug, Clone, Copy)]
    struct CGPoint {
        x: f64,
        y: f64,
    }

    /// CGEventTap 回调函数（被动模式，返回值会被忽略）
    extern "C" fn cg_event_callback(
        _proxy: *mut c_void,
        event_type: CGEventType,
        event: CGEventRef,
        _user_info: *mut c_void,
    ) -> CGEventRef {
        // 安全封装：所有操作都是原子的，不会 panic
        unsafe {
            let pos = CGEventGetLocation(event);

            match event_type {
                K_CG_EVENT_RIGHT_MOUSE_DOWN => {
                    store_f64(&RIGHT_DOWN_X, pos.x);
                    store_f64(&RIGHT_DOWN_Y, pos.y);
                    RIGHT_DOWN_TIME_MS.store(now_ms(), Ordering::SeqCst);
                    RIGHT_BUTTON_DOWN.store(true, Ordering::SeqCst);
                }
                K_CG_EVENT_RIGHT_MOUSE_UP => {
                    RIGHT_BUTTON_DOWN.store(false, Ordering::SeqCst);
                }
                K_CG_EVENT_MOUSE_MOVED | K_CG_EVENT_RIGHT_MOUSE_DRAGGED => {
                    // 鼠标移动时检查是否超出阈值
                    if RIGHT_BUTTON_DOWN.load(Ordering::SeqCst) {
                        let dx = pos.x - load_f64(&RIGHT_DOWN_X);
                        let dy = pos.y - load_f64(&RIGHT_DOWN_Y);
                        if dx * dx + dy * dy > MOVE_CANCEL_THRESHOLD_SQ {
                            RIGHT_BUTTON_DOWN.store(false, Ordering::SeqCst);
                        }
                    }
                }
                _ => {}
            }
        }

        // 被动模式下返回值会被忽略，但保持 API 兼容
        event
    }

    // ── 创建被动 CGEventTap ──
    unsafe {
        let tap = CGEventTapCreate(
            K_CG_SESSION_EVENT_TAP,
            K_CG_HEAD_INSERT_EVENT_TAP,
            K_CG_EVENT_TAP_OPTION_LISTEN_ONLY, // 关键：被动模式
            event_mask,
            cg_event_callback,
            ptr::null_mut(),
        );

        if tap.is_null() {
            error!("创建 CGEventTap 失败（可能需要辅助功能权限）");
            return;
        }

        let source = CFMachPortCreateRunLoopSource(ptr::null(), tap, 0);
        if source.is_null() {
            error!("创建 CFRunLoopSource 失败");
            CFRelease(tap);
            return;
        }

        let run_loop = CFRunLoopGetCurrent();
        CFRunLoopAddSource(run_loop, source, kCFRunLoopCommonModes);

        info!("Core Graphics 被动事件监听已就绪");

        // 进入 CFRunLoop（阻塞当前线程）
        CFRunLoopRun();

        // CFRunLoopRun 正常返回时清理（通常不会到达这里）
        CFRelease(source);
        CFRelease(tap);
    }
}
