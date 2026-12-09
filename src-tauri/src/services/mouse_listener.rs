// @author ixxxxoooo
//! 全局鼠标事件监听服务 — 检测长按右键或鼠标中键触发超级面板
//!
//! 使用 Core Graphics 被动事件监听（kCGEventTapOptionListenOnly），
//! 不会干预事件分发，避免与 Tauri 全局快捷键冲突。
//!
//! 架构说明：
//! - 单独线程中创建 CFRunLoop + CGEventTap（被动模式）
//! - 回调中通过 Atomic 状态记录最新鼠标位置与按压状态
//! - 独立检测线程读取状态，达标后快速唤醒超级面板

use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicPtr, AtomicU64, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use log::{error, info, warn};
use tauri::AppHandle;

use crate::services::settings_service;

// ── 全局状态标志 ──

static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();

/// 鼠标监听是否正在运行
static LISTENER_RUNNING: AtomicBool = AtomicBool::new(false);

/// 右键是否当前处于按下状态
static RIGHT_BUTTON_DOWN: AtomicBool = AtomicBool::new(false);

/// 右键按下时的时间戳（毫秒，UNIX_EPOCH 起算）
static RIGHT_DOWN_TIME_MS: AtomicU64 = AtomicU64::new(0);

/// 右键按下时的鼠标 X 坐标
static RIGHT_DOWN_X: AtomicU64 = AtomicU64::new(0);

/// 右键按下时的鼠标 Y 坐标
static RIGHT_DOWN_Y: AtomicU64 = AtomicU64::new(0);

/// 最新记录的鼠标全局 X 坐标
static LAST_MOUSE_X: AtomicU64 = AtomicU64::new(0);

/// 最新记录的鼠标全局 Y 坐标
static LAST_MOUSE_Y: AtomicU64 = AtomicU64::new(0);

/// 是否已记录过有效的鼠标移动事件
static HAS_MOUSE_MOVED: AtomicBool = AtomicBool::new(false);

/// 鼠标中键触发是否启用（缓存）
static MIDDLE_CLICK_ENABLED: AtomicBool = AtomicBool::new(false);

/// 右键长按判定阈值（毫秒，运行时可热更新；中键不受此限制）
static MOUSE_THRESHOLD_MS: AtomicU64 = AtomicU64::new(450);

/// 本次鼠标中键是否已触发超级面板（用于拦截宿主应用事件，防止清除文本选中高亮）
static MIDDLE_CLICK_TRIGGERED: AtomicBool = AtomicBool::new(false);

/// 本次长按右键是否已成功触发超级面板（用于在释放时拦截底层系统的 rightMouseUp 事件）
static RIGHT_LONG_PRESS_TRIGGERED: AtomicBool = AtomicBool::new(false);

/// 鼠标微动取消触发的像素阈值（平方值，400 = 20px，提供舒适的人体工学容差）
const MOVE_CANCEL_THRESHOLD_SQ: f64 = 400.0;

/// CGEventTapCreate 返回的 CFMachPortRef，用于在回调中正确调用 CGEventTapEnable
/// 注意：回调的 proxy 参数是 CGEventTapProxy，并非 CFMachPortRef，不可混用，
/// 否则在 Apple Silicon 上会触发 PAC 指针认证陷阱 (EXC_BREAKPOINT / SIGTRAP)
static EVENT_TAP_PORT: AtomicPtr<c_void> = AtomicPtr::new(std::ptr::null_mut());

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

/// 获取最后记录的鼠标位置（多显示器下支持负坐标，如左侧/上方副屏）
pub fn get_last_cursor_position() -> Option<(f64, f64)> {
    if HAS_MOUSE_MOVED.load(Ordering::SeqCst) {
        let x = load_f64(&LAST_MOUSE_X);
        let y = load_f64(&LAST_MOUSE_Y);
        Some((x, y))
    } else {
        None
    }
}

/// 刷新鼠标中键触发开关缓存
pub fn set_middle_click_enabled(enabled: bool) {
    MIDDLE_CLICK_ENABLED.store(enabled, Ordering::SeqCst);
}

/// 刷新右键长按判定阈值缓存（毫秒）
pub fn set_mouse_threshold(ms: u64) {
    let clamped = ms.clamp(50, 1500);
    MOUSE_THRESHOLD_MS.store(clamped, Ordering::SeqCst);
}

/// 启动全局鼠标监听
///
/// @param app Tauri 应用句柄
pub fn start_mouse_listener(app: AppHandle) {
    let _ = APP_HANDLE.set(app.clone());

    let mid_enabled = settings_service::get_setting("super_panel_middle_click_enabled")
        .map(|v| v == "true")
        .unwrap_or(true);
    MIDDLE_CLICK_ENABLED.store(mid_enabled, Ordering::SeqCst);

    let threshold = settings_service::get_setting("super_panel_mouse_threshold")
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(450)
        .clamp(50, 1500);
    MOUSE_THRESHOLD_MS.store(threshold, Ordering::SeqCst);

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
            warn!("Core Graphics 事件监听已退出");
            LISTENER_RUNNING.store(false, Ordering::SeqCst);
        })
        .expect("创建鼠标监听线程失败");

    // 线程 2: 长按检测（轮询原子状态；阈值可热更新）
    let app_detector = app.clone();
    std::thread::Builder::new()
        .name("mouse-longpress-detector".into())
        .spawn(move || {
            info!(
                "长按检测线程启动，初始阈值: {}ms",
                MOUSE_THRESHOLD_MS.load(Ordering::SeqCst)
            );

            let mut triggered = false;

            loop {
                if !LISTENER_RUNNING.load(Ordering::SeqCst) {
                    info!("长按检测线程收到停止信号，退出");
                    break;
                }

                let threshold_ms = MOUSE_THRESHOLD_MS.load(Ordering::SeqCst);
                // 低阈值时提高轮询频率，保证 50ms 档位可感知
                let sleep_ms = if threshold_ms <= 100 { 10 } else { 40 };
                std::thread::sleep(Duration::from_millis(sleep_ms));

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
                    RIGHT_LONG_PRESS_TRIGGERED.store(true, Ordering::SeqCst);
                    info!("长按右键触发超级面板（按住 {}ms）", elapsed);
                    crate::services::shortcut_service::trigger_super_panel_v2(&app_detector);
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
pub fn is_listener_running() -> bool {
    LISTENER_RUNNING.load(Ordering::SeqCst)
}

// ── macOS Core Graphics 被动事件监听 ──

fn start_cg_event_tap() {
    use std::ptr;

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
    const K_CG_EVENT_TAP_OPTION_DEFAULT: CGEventTapOptions = 0;
    const K_CG_EVENT_TAP_OPTION_LISTEN_ONLY: CGEventTapOptions = 1;

    const K_CG_EVENT_RIGHT_MOUSE_DOWN: CGEventType = 3;
    const K_CG_EVENT_RIGHT_MOUSE_UP: CGEventType = 4;
    const K_CG_EVENT_MOUSE_MOVED: CGEventType = 5;
    const K_CG_EVENT_RIGHT_MOUSE_DRAGGED: CGEventType = 7;
    const K_CG_EVENT_OTHER_MOUSE_DOWN: CGEventType = 25;
    const K_CG_EVENT_OTHER_MOUSE_UP: CGEventType = 26;

    // 系统事件 Tap 被挂起时的特殊事件类型
    const K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT: u32 = 0xFFFFFFFE;
    const K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT: u32 = 0xFFFFFFFF;

    // 事件掩码
    let event_mask: CGEventMask = (1 << K_CG_EVENT_RIGHT_MOUSE_DOWN)
        | (1 << K_CG_EVENT_RIGHT_MOUSE_UP)
        | (1 << K_CG_EVENT_MOUSE_MOVED)
        | (1 << K_CG_EVENT_RIGHT_MOUSE_DRAGGED)
        | (1 << K_CG_EVENT_OTHER_MOUSE_DOWN)
        | (1 << K_CG_EVENT_OTHER_MOUSE_UP);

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

        fn CGEventTapEnable(tap: CFMachPortRef, enable: bool);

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
        fn CGEventGetIntegerValueField(event: CGEventRef, field: u32) -> i64;

        static kCFRunLoopCommonModes: CFStringRef;
    }

    #[repr(C)]
    #[derive(Debug, Clone, Copy)]
    struct CGPoint {
        x: f64,
        y: f64,
    }

    // kCGMouseEventButtonNumber 苹果官方 CoreGraphics 字段编号为 3
    const K_CG_MOUSE_EVENT_BUTTON_NUMBER: u32 = 3;

    extern "C" fn cg_event_callback(
        _proxy: *mut c_void,
        event_type: CGEventType,
        event: CGEventRef,
        _user_info: *mut c_void,
    ) -> CGEventRef {
        unsafe {
            // 系统事件 tap 超时保护：自动重新唤醒
            // 注意：必须使用 CGEventTapCreate 返回的 CFMachPortRef 来调用 CGEventTapEnable，
            // 而非回调的 proxy 参数（CGEventTapProxy）。两者类型不同，在 Apple Silicon 上
            // 传入错误类型会导致 PAC 指针认证失败崩溃。
            if event_type == K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT
                || event_type == K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT
            {
                let tap_port = EVENT_TAP_PORT.load(Ordering::SeqCst);
                if !tap_port.is_null() {
                    warn!(
                        "CGEventTap 被系统挂起（event_type=0x{:X}），正在重新启用",
                        event_type
                    );
                    CGEventTapEnable(tap_port, true);
                }
                return event;
            }

            let pos = CGEventGetLocation(event);
            store_f64(&LAST_MOUSE_X, pos.x);
            store_f64(&LAST_MOUSE_Y, pos.y);
            HAS_MOUSE_MOVED.store(true, Ordering::SeqCst);

            match event_type {
                K_CG_EVENT_RIGHT_MOUSE_DOWN => {
                    store_f64(&RIGHT_DOWN_X, pos.x);
                    store_f64(&RIGHT_DOWN_Y, pos.y);
                    RIGHT_DOWN_TIME_MS.store(now_ms(), Ordering::SeqCst);
                    RIGHT_BUTTON_DOWN.store(true, Ordering::SeqCst);
                    RIGHT_LONG_PRESS_TRIGGERED.store(false, Ordering::SeqCst);
                }
                K_CG_EVENT_RIGHT_MOUSE_UP => {
                    RIGHT_BUTTON_DOWN.store(false, Ordering::SeqCst);
                    // 若本次长按已触发超级面板，吃掉本次释放事件，防止宿主应用弹出右键菜单或抢走焦点
                    if RIGHT_LONG_PRESS_TRIGGERED.swap(false, Ordering::SeqCst) {
                        info!("长按右键已释放，拦截底层系统的 rightMouseUp 事件");
                        return ptr::null_mut();
                    }
                }
                K_CG_EVENT_MOUSE_MOVED | K_CG_EVENT_RIGHT_MOUSE_DRAGGED => {
                    if RIGHT_BUTTON_DOWN.load(Ordering::SeqCst) {
                        let dx = pos.x - load_f64(&RIGHT_DOWN_X);
                        let dy = pos.y - load_f64(&RIGHT_DOWN_Y);
                        if dx * dx + dy * dy > MOVE_CANCEL_THRESHOLD_SQ {
                            RIGHT_BUTTON_DOWN.store(false, Ordering::SeqCst);
                            RIGHT_LONG_PRESS_TRIGGERED.store(false, Ordering::SeqCst);
                        }
                    }
                }
                K_CG_EVENT_OTHER_MOUSE_DOWN => {
                    let btn = CGEventGetIntegerValueField(event, K_CG_MOUSE_EVENT_BUTTON_NUMBER);
                    // 按钮编号 2 代表鼠标中键（滚轮按下）
                    if btn == 2 && MIDDLE_CLICK_ENABLED.load(Ordering::SeqCst) {
                        MIDDLE_CLICK_TRIGGERED.store(true, Ordering::SeqCst);
                        if let Some(app) = APP_HANDLE.get() {
                            info!("鼠标中键单击触发超级面板（拦截底层事件以保持文本选中）");
                            crate::services::shortcut_service::trigger_super_panel_v2(app);
                        }
                        // 主动拦截（吃掉）中键按下事件，防止底层宿主应用收到鼠标点击而取消已选中的文本
                        return ptr::null_mut();
                    }
                }
                K_CG_EVENT_OTHER_MOUSE_UP => {
                    let btn = CGEventGetIntegerValueField(event, K_CG_MOUSE_EVENT_BUTTON_NUMBER);
                    if btn == 2 && MIDDLE_CLICK_TRIGGERED.swap(false, Ordering::SeqCst) {
                        info!("鼠标中键已释放，拦截底层系统的 otherMouseUp 事件");
                        return ptr::null_mut();
                    }
                }
                _ => {}
            }
        }

        event
    }

    unsafe {
        // 优先尝试 DEFAULT 模式以支持事件拦截过滤；如权限受限则降级至 LISTEN_ONLY 模式
        let mut tap = CGEventTapCreate(
            K_CG_SESSION_EVENT_TAP,
            K_CG_HEAD_INSERT_EVENT_TAP,
            K_CG_EVENT_TAP_OPTION_DEFAULT,
            event_mask,
            cg_event_callback,
            ptr::null_mut(),
        );

        if tap.is_null() {
            warn!("使用 DEFAULT 模式创建 CGEventTap 失败，降级至 LISTEN_ONLY 模式");
            tap = CGEventTapCreate(
                K_CG_SESSION_EVENT_TAP,
                K_CG_HEAD_INSERT_EVENT_TAP,
                K_CG_EVENT_TAP_OPTION_LISTEN_ONLY,
                event_mask,
                cg_event_callback,
                ptr::null_mut(),
            );
        }

        if tap.is_null() {
            error!("创建 CGEventTap 失败（可能需要辅助功能权限）");
            return;
        }

        // 将 CFMachPortRef 存入全局变量，供回调中正确调用 CGEventTapEnable
        EVENT_TAP_PORT.store(tap, Ordering::SeqCst);

        let source = CFMachPortCreateRunLoopSource(ptr::null(), tap, 0);
        if source.is_null() {
            error!("创建 CFRunLoopSource 失败");
            CFRelease(tap);
            return;
        }

        let run_loop = CFRunLoopGetCurrent();
        CFRunLoopAddSource(run_loop, source, kCFRunLoopCommonModes);

        info!("Core Graphics 事件监听已就绪");
        CFRunLoopRun();

        // 退出 RunLoop 后清空全局 tap 指针，防止悬垂引用
        EVENT_TAP_PORT.store(ptr::null_mut(), Ordering::SeqCst);

        CFRelease(source);
        CFRelease(tap);
    }
}
