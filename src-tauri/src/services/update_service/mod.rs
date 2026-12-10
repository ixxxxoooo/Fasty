// @author ixxxxoooo
//! 应用内自动更新（仅 macOS）
//!
//! 流程：读取 GitHub Release 的 `appcast.json` → 发现新版本 → 下载 DMG → sha256 校验 →
//! 解包出新 `.app` → 生成替换脚本 → 用户点「重启更新」后退出，由脚本替换并重新打开。
//! 状态通过 `update-state` 事件广播给所有窗口，前端也可用 `update_get_state` 读取当前快照。

mod appcast;
mod install;

use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

use crate::error::{AppError, AppResult};
use crate::services::lock_util::LockRecover;
use crate::services::settings_service;
use appcast::{appcast_url, fetch_appcast, is_newer, Appcast};

/// 状态变更事件名
pub const UPDATE_STATE_EVENT: &str = "update-state";
/// 设置项：发现新版本后是否自动下载（默认开）
const SETTING_AUTO_UPDATE: &str = "auto_update";
/// 启动后首次后台检查的延迟（避开启动高峰）
const INITIAL_CHECK_DELAY: Duration = Duration::from_secs(30);
/// 后台检查间隔
const CHECK_INTERVAL: Duration = Duration::from_secs(3600);
/// 下载包的本地文件名
const PACKAGE_FILE: &str = "download.dmg";

/// 更新阶段
#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum UpdatePhase {
    /// 尚未检查
    Idle,
    /// 检查中
    Checking,
    /// 已是最新
    Latest,
    /// 发现新版本（未下载）
    Found,
    /// 下载中
    Downloading,
    /// 校验中
    Verifying,
    /// 解包中
    Unpacking,
    /// 已就绪，等待重启应用
    Ready,
    /// 出错
    Error,
}

/// 推送给前端的更新状态快照
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct UpdateState {
    pub phase: UpdatePhase,
    /// 当前运行版本
    pub current_version: String,
    /// 新版本号（发现 / 下载 / 就绪阶段）
    pub version: Option<String>,
    /// 更新说明（分号分隔）
    pub notes: Option<String>,
    /// 下载进度 0~100
    pub percent: u8,
    /// 出错详情
    pub error: Option<String>,
    /// 出错阶段：check / download / verify / unpack / install
    pub error_stage: Option<String>,
}

impl UpdateState {
    fn initial() -> Self {
        Self {
            phase: UpdatePhase::Idle,
            current_version: env!("CARGO_PKG_VERSION").to_string(),
            version: None,
            notes: None,
            percent: 0,
            error: None,
            error_stage: None,
        }
    }
}

/// 内部状态：对外快照 + 已发现的版本条目 + 已暂存的新 `.app`
struct Inner {
    state: UpdateState,
    found: Option<Appcast>,
    staged_app: Option<PathBuf>,
}

fn inner() -> &'static Mutex<Inner> {
    static INNER: OnceLock<Mutex<Inner>> = OnceLock::new();
    INNER.get_or_init(|| {
        Mutex::new(Inner { state: UpdateState::initial(), found: None, staged_app: None })
    })
}

/// 同一时刻只允许一个检查流程
static CHECKING: AtomicBool = AtomicBool::new(false);

/// 读取当前状态快照
pub fn get_state() -> UpdateState {
    inner().lock_or_recover().state.clone()
}

/// 是否已有下载好的更新等待重启
pub fn is_ready() -> bool {
    get_state().phase == UpdatePhase::Ready
}

/// 下载 / 校验 / 解包中或已就绪时，不允许被新的检查覆盖
fn is_busy() -> bool {
    matches!(
        get_state().phase,
        UpdatePhase::Downloading | UpdatePhase::Verifying | UpdatePhase::Unpacking | UpdatePhase::Ready
    )
}

/// 修改状态并广播
fn update_state(app: &AppHandle, f: impl FnOnce(&mut UpdateState)) {
    let snapshot = {
        let mut guard = inner().lock_or_recover();
        f(&mut guard.state);
        guard.state.clone()
    };
    if let Err(e) = app.emit(UPDATE_STATE_EVENT, &snapshot) {
        log::warn!("广播更新状态失败: {e}");
    }
}

/// 进入出错状态
fn set_error(app: &AppHandle, stage: &str, err: &AppError) {
    log::warn!("更新失败 [{stage}]: {err}");
    update_state(app, |s| {
        s.phase = UpdatePhase::Error;
        s.error = Some(err.to_string());
        s.error_stage = Some(stage.to_string());
    });
}

/// 偏好：发现新版本后自动下载（缺省为开）
fn auto_update_enabled() -> bool {
    settings_service::get_setting(SETTING_AUTO_UPDATE).as_deref() != Some("false")
}

/// 检查更新
///
/// @param silent 后台静默检查：不显示「检查中」，失败只写日志、不改界面状态
/// @return 检查结束后的状态快照
pub async fn check(app: &AppHandle, silent: bool) -> UpdateState {
    if is_busy() || CHECKING.swap(true, Ordering::SeqCst) {
        return get_state();
    }
    if !silent {
        update_state(app, |s| {
            s.phase = UpdatePhase::Checking;
            s.error = None;
            s.error_stage = None;
        });
    }
    let result = fetch_appcast(&appcast_url()).await;
    CHECKING.store(false, Ordering::SeqCst);
    match result {
        Err(e) if silent => log::info!("后台检查更新失败: {e}"),
        Err(e) => set_error(app, "check", &e),
        Ok(Some(entry)) if is_newer(&entry.version, &get_state().current_version) => {
            on_found(app, entry).await;
        }
        Ok(_) => update_state(app, |s| {
            s.phase = UpdatePhase::Latest;
            s.version = None;
        }),
    }
    get_state()
}

/// 发现新版本：记录条目；偏好允许且可替换时直接下载，否则停在「发现新版本」
async fn on_found(app: &AppHandle, entry: Appcast) {
    log::info!("发现新版本 {}", entry.version);
    let (version, notes) = (entry.version.clone(), entry.notes.clone());
    inner().lock_or_recover().found = Some(entry);
    update_state(app, |s| {
        s.phase = UpdatePhase::Found;
        s.version = Some(version);
        s.notes = Some(notes);
        s.percent = 0;
    });
    if auto_update_enabled() && install::bundle_path().is_some() {
        download(app).await;
    }
}

/// 下载已发现的新版本并准备好替换脚本
pub async fn download(app: &AppHandle) {
    let Some(entry) = inner().lock_or_recover().found.clone() else {
        set_error(app, "check", &AppError::NotFound("没有可下载的新版本".into()));
        return;
    };
    let Some(target) = install::bundle_path() else {
        set_error(app, "install", &AppError::Internal("开发版不支持自动更新".into()));
        return;
    };
    if !install::can_replace(&target) {
        set_error(app, "install", &AppError::PermissionDenied("应用所在目录不可写".into()));
        return;
    }
    update_state(app, |s| {
        s.phase = UpdatePhase::Downloading;
        s.percent = 0;
        s.error = None;
        s.error_stage = None;
    });
    let pkg = install::work_dir().join(PACKAGE_FILE);
    let progress_app = app.clone();
    let downloaded = install::download_package(&entry.url, &pkg, |pct| {
        update_state(&progress_app, |s| s.percent = pct);
    })
    .await;
    if let Err(e) = downloaded {
        return set_error(app, "download", &e);
    }
    stage_package(app, &entry, &pkg, &target).await;
}

/// 校验 → 解包 → 写替换脚本 → 置为就绪
async fn stage_package(app: &AppHandle, entry: &Appcast, pkg: &std::path::Path, target: &std::path::Path) {
    update_state(app, |s| s.phase = UpdatePhase::Verifying);
    let (pkg_owned, sha) = (pkg.to_path_buf(), entry.sha256.clone());
    let verified = run_blocking(move || install::verify_sha256(&pkg_owned, &sha)).await;
    if let Err(e) = verified {
        return set_error(app, "verify", &e);
    }
    update_state(app, |s| s.phase = UpdatePhase::Unpacking);
    let (pkg_owned, staging) = (pkg.to_path_buf(), install::work_dir().join("staging"));
    let staged = match run_blocking(move || install::unpack_dmg(&pkg_owned, &staging)).await {
        Ok(path) => path,
        Err(e) => return set_error(app, "unpack", &e),
    };
    if let Err(e) = install::write_replace_script(&staged, target, &install::replace_script_path()) {
        return set_error(app, "install", &e);
    }
    inner().lock_or_recover().staged_app = Some(staged);
    update_state(app, |s| {
        s.phase = UpdatePhase::Ready;
        s.percent = 100;
    });
    log::info!("更新 {} 已就绪，等待重启", entry.version);
}

/// 在阻塞线程池执行同步任务，并把线程异常归为 `TaskJoin`
async fn run_blocking<T: Send + 'static>(
    job: impl FnOnce() -> AppResult<T> + Send + 'static,
) -> AppResult<T> {
    tokio::task::spawn_blocking(job)
        .await
        .map_err(|e| AppError::TaskJoin(e.to_string()))?
}

/// 重启并应用更新：启动替换脚本后退出当前进程
pub fn apply(app: &AppHandle) -> AppResult<()> {
    if !is_ready() {
        return Err(AppError::InvalidArgument("还没有可安装的更新".into()));
    }
    let script = install::replace_script_path();
    if !script.exists() {
        return Err(AppError::NotFound("找不到更新脚本，请重新检查更新".into()));
    }
    spawn_detached(&script)?;
    log::info!("退出以应用更新");
    crate::app::tray::remove_tray(app);
    app.exit(0);
    Ok(())
}

/// 以独立进程组启动脚本，避免随当前进程退出被一并终止
fn spawn_detached(script: &std::path::Path) -> AppResult<()> {
    use std::os::unix::process::CommandExt;
    use std::process::{Command, Stdio};
    Command::new("/bin/sh")
        .arg(script)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn()?;
    Ok(())
}

/// 启动后台定时检查（开发版 / 非 .app 包内运行直接跳过）
pub fn start_background(app: AppHandle) {
    if install::bundle_path().is_none() {
        log::info!("非 .app 包内运行，跳过后台检查更新");
        return;
    }
    let spawned = std::thread::Builder::new().name("update-check".into()).spawn(move || {
        std::thread::sleep(INITIAL_CHECK_DELAY);
        loop {
            tauri::async_runtime::block_on(check(&app, true));
            std::thread::sleep(CHECK_INTERVAL);
        }
    });
    if let Err(e) = spawned {
        log::warn!("启动后台更新检查线程失败: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spawn_detached_runs_script() {
        let dir = tempfile::tempdir().unwrap();
        let marker = dir.path().join("done");
        let script = dir.path().join("s.sh");
        std::fs::write(&script, format!("#!/bin/sh\ntouch '{}'\n", marker.display())).unwrap();
        spawn_detached(&script).unwrap();
        for _ in 0..50 {
            if marker.exists() {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        panic!("脚本未在预期时间内执行");
    }

    #[test]
    fn initial_state_is_idle_with_current_version() {
        let s = UpdateState::initial();
        assert_eq!(s.phase, UpdatePhase::Idle);
        assert_eq!(s.current_version, env!("CARGO_PKG_VERSION"));
    }
}
