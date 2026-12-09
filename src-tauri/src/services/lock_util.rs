// @author ixxxxoooo
//! 互斥锁工具 — 锁中毒时恢复而非 panic
//!
//! 某个线程在持锁期间 panic 会让 `Mutex` 进入 poisoned 状态，随后的 `lock().unwrap()`
//! 会连带 panic，造成整条 IPC 通道或后台线程级联崩溃。这里统一改为记录告警并取回内部数据继续运行。

use std::sync::{Mutex, MutexGuard};

/// 为 `Mutex` 提供可恢复的加锁方法
pub trait LockRecover<T> {
    /// 加锁；若锁已中毒，记录告警并返回内部数据的守卫
    fn lock_or_recover(&self) -> MutexGuard<'_, T>;
}

impl<T> LockRecover<T> for Mutex<T> {
    fn lock_or_recover(&self) -> MutexGuard<'_, T> {
        self.lock().unwrap_or_else(|poisoned| {
            log::warn!("互斥锁已中毒，已恢复内部数据继续运行");
            poisoned.into_inner()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

    #[test]
    fn test_lock_or_recover_normal() {
        let m = Mutex::new(1);
        *m.lock_or_recover() += 1;
        assert_eq!(*m.lock_or_recover(), 2);
    }

    #[test]
    fn test_lock_or_recover_after_poison() {
        let m = Arc::new(Mutex::new(7));
        let cloned = Arc::clone(&m);
        let _ = std::thread::spawn(move || {
            let _guard = cloned.lock().expect("加锁失败");
            panic!("模拟持锁 panic");
        })
        .join();
        assert!(m.lock().is_err(), "锁应已中毒");
        assert_eq!(*m.lock_or_recover(), 7);
    }
}
