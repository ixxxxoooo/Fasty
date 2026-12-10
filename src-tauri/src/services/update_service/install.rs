// @author ixxxxoooo
//! 更新安装：下载 → sha256 校验 → 解包 DMG → 生成「退出后替换 .app 并重启」脚本

use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use super::appcast::describe_http_error;
use crate::error::{AppError, AppResult};

/// 下载连接超时
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
/// 下载读取超时（两次数据块之间的最长空闲）
const READ_TIMEOUT: Duration = Duration::from_secs(60);
/// 替换脚本等待旧进程退出的最长时间（100 次 × 0.1 秒）
const WAIT_EXIT_TICKS: u32 = 100;

/// 从可执行文件路径推断所在的 `.app` 包；非包内运行（开发模式 / cargo run）返回 `None`
pub fn bundle_path() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?.canonicalize().ok()?;
    exe.ancestors()
        .find(|p| p.extension().is_some_and(|ext| ext == "app"))
        .map(Path::to_path_buf)
}

/// 更新工作目录（下载包、解包暂存与替换脚本都放这里）
pub fn work_dir() -> PathBuf {
    dirs::cache_dir().unwrap_or_else(std::env::temp_dir).join("Fasty").join("update")
}

/// 替换脚本路径
pub fn replace_script_path() -> PathBuf {
    work_dir().join("replace-fasty.sh")
}

/// 目标 `.app` 所在目录是否可写（不可写时无法替换，例如被管理员安装到只读位置）
pub fn can_replace(target: &Path) -> bool {
    target
        .parent()
        .is_some_and(|dir| tempfile::Builder::new().prefix(".fasty-write-test").tempfile_in(dir).is_ok())
}

/// 流式下载安装包并回调进度（百分比 0~100，仅在变化时回调）
///
/// @param url 下载地址
/// @param dest 保存路径
/// @param on_progress 进度回调
pub async fn download_package(
    url: &str,
    dest: &Path,
    mut on_progress: impl FnMut(u8),
) -> AppResult<()> {
    let client = reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(READ_TIMEOUT)
        .build()
        .map_err(|e| AppError::Internal(format!("创建 HTTP 客户端失败: {e}")))?;
    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("下载请求失败: {}", describe_http_error(&e))))?;
    if !resp.status().is_success() {
        // 404 / 5xx 的错误页不能当安装包存下来
        return Err(AppError::Internal(format!("下载失败 HTTP {}", resp.status().as_u16())));
    }
    if let Some(dir) = dest.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let total = resp.content_length().unwrap_or(0);
    let mut file = std::fs::File::create(dest)?;
    let (mut received, mut last_pct) = (0u64, 0u8);
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| AppError::Internal(format!("下载中断: {}", describe_http_error(&e))))?;
        file.write_all(&chunk)?;
        received += chunk.len() as u64;
        if total > 0 {
            let pct = (received * 100 / total).min(100) as u8;
            if pct != last_pct {
                last_pct = pct;
                on_progress(pct);
            }
        }
    }
    file.flush()?;
    Ok(())
}

/// 计算文件 sha256（小写十六进制）
pub fn sha256_file(path: &Path) -> AppResult<String> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    std::io::copy(&mut file, &mut hasher)?;
    Ok(hasher.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/// 校验文件 sha256；`expected` 为空时跳过
pub fn verify_sha256(path: &Path, expected: &str) -> AppResult<()> {
    let expected = expected.trim();
    if expected.is_empty() {
        return Ok(());
    }
    let actual = sha256_file(path)?;
    if actual.eq_ignore_ascii_case(expected) {
        Ok(())
    } else {
        Err(AppError::Internal("校验和不匹配".into()))
    }
}

/// 挂载 DMG，把其中的 `.app` 复制到 `staging`，返回暂存后的 `.app` 路径
///
/// @param dmg DMG 文件路径
/// @param staging 暂存目录（会先清空重建）
pub fn unpack_dmg(dmg: &Path, staging: &Path) -> AppResult<PathBuf> {
    let _ = std::fs::remove_dir_all(staging);
    std::fs::create_dir_all(staging)?;
    let mount = staging.join("mnt");
    std::fs::create_dir_all(&mount)?;
    let out = Command::new("hdiutil")
        .args(["attach", "-nobrowse", "-readonly", "-mountpoint"])
        .arg(&mount)
        .arg(dmg)
        .output()?;
    if !out.status.success() {
        return Err(AppError::Internal(format!(
            "挂载 DMG 失败: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        )));
    }
    let result = copy_app_from(&mount, staging);
    // 无论复制是否成功都要卸载，否则磁盘镜像会一直挂着
    if let Err(e) = Command::new("hdiutil").arg("detach").arg(&mount).arg("-quiet").output() {
        log::warn!("卸载 DMG 失败: {e}");
    }
    result
}

/// 把 `src_dir` 下第一个 `.app` 用 ditto 复制到 `dest_dir`
fn copy_app_from(src_dir: &Path, dest_dir: &Path) -> AppResult<PathBuf> {
    let app = std::fs::read_dir(src_dir)?
        .filter_map(Result::ok)
        .map(|e| e.path())
        .find(|p| p.extension().is_some_and(|ext| ext == "app"))
        .ok_or_else(|| AppError::NotFound("安装包中未找到 .app".into()))?;
    let dest = dest_dir.join(app.file_name().unwrap_or_default());
    let out = Command::new("ditto").arg(&app).arg(&dest).output()?;
    if !out.status.success() {
        return Err(AppError::Internal(format!(
            "复制应用失败: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        )));
    }
    Ok(dest)
}

/// 单引号转义，保证路径含空格 / 引号也能安全嵌入 shell
fn sh_quote(p: &Path) -> String {
    format!("'{}'", p.to_string_lossy().replace('\'', "'\\''"))
}

/// 生成替换脚本内容：等旧进程退出 → 复制到临时位置 → 原子替换 → 清隔离属性 → 重新打开
///
/// 先复制到 `<target>.updating` 再 `mv`，复制失败时原应用保持完好。
pub fn replace_script_body(pid: u32, staged_app: &Path, target: &Path) -> String {
    let (src, dst) = (sh_quote(staged_app), sh_quote(target));
    let tmp = sh_quote(&PathBuf::from(format!("{}.updating", target.to_string_lossy())));
    format!(
        "#!/bin/sh\n\
         i=0\n\
         while kill -0 {pid} 2>/dev/null && [ $i -lt {WAIT_EXIT_TICKS} ]; do sleep 0.1; i=$((i+1)); done\n\
         rm -rf {tmp}\n\
         if ditto {src} {tmp}; then rm -rf {dst} && mv {tmp} {dst}; else rm -rf {tmp}; fi\n\
         xattr -dr com.apple.quarantine {dst} 2>/dev/null\n\
         open {dst}\n"
    )
}

/// 写出替换脚本并赋可执行权限
pub fn write_replace_script(staged_app: &Path, target: &Path, script: &Path) -> AppResult<()> {
    let body = replace_script_body(std::process::id(), staged_app, target);
    std::fs::write(script, body)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(script, std::fs::Permissions::from_mode(0o755))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_of_known_content() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.bin");
        std::fs::write(&path, b"abc").unwrap();
        let expected = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        assert_eq!(sha256_file(&path).unwrap(), expected);
        assert!(verify_sha256(&path, expected).is_ok());
        assert!(verify_sha256(&path, &expected.to_uppercase()).is_ok());
        assert!(verify_sha256(&path, "deadbeef").is_err());
        assert!(verify_sha256(&path, "").is_ok());
    }

    #[test]
    fn script_quotes_paths_with_spaces_and_quotes() {
        let body = replace_script_body(
            42,
            Path::new("/tmp/stage dir/Fasty.app"),
            Path::new("/Applications/Fa'sty.app"),
        );
        assert!(body.contains("kill -0 42"));
        assert!(body.contains("'/tmp/stage dir/Fasty.app'"));
        assert!(body.contains("'/Applications/Fa'\\''sty.app'"));
        assert!(body.contains("com.apple.quarantine"));
        assert!(body.trim_end().ends_with("open '/Applications/Fa'\\''sty.app'"));
    }

    #[test]
    fn can_replace_detects_writable_dir() {
        let dir = tempfile::tempdir().unwrap();
        assert!(can_replace(&dir.path().join("Fasty.app")));
        assert!(!can_replace(Path::new("/nonexistent-dir-xyz/Fasty.app")));
    }

    #[test]
    fn write_script_is_executable() {
        let dir = tempfile::tempdir().unwrap();
        let script = dir.path().join("r.sh");
        write_replace_script(Path::new("/a/F.app"), Path::new("/b/F.app"), &script).unwrap();
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(&script).unwrap().permissions().mode() & 0o111, 0o111);
    }

    /// 真实 hdiutil：把带 .app 的目录打成 DMG，再解包验证
    #[cfg(target_os = "macos")]
    #[test]
    fn unpacks_app_from_real_dmg() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("src");
        std::fs::create_dir_all(src.join("Fasty.app/Contents")).unwrap();
        std::fs::write(src.join("Fasty.app/Contents/marker.txt"), b"v2").unwrap();
        let dmg = dir.path().join("test.dmg");
        let out = Command::new("hdiutil")
            .args(["create", "-quiet", "-volname", "FastyTest", "-srcfolder"])
            .arg(&src)
            .arg(&dmg)
            .output()
            .unwrap();
        assert!(out.status.success(), "hdiutil create 失败");
        let staged = unpack_dmg(&dmg, &dir.path().join("staging")).unwrap();
        assert!(staged.ends_with("Fasty.app"));
        assert_eq!(std::fs::read(staged.join("Contents/marker.txt")).unwrap(), b"v2");
    }

    /// 没有 .app 的 DMG 应报错且仍然卸载
    #[cfg(target_os = "macos")]
    #[test]
    fn dmg_without_app_is_error() {
        let dir = tempfile::tempdir().unwrap();
        let src = dir.path().join("src");
        std::fs::create_dir_all(&src).unwrap();
        std::fs::write(src.join("readme.txt"), b"x").unwrap();
        let dmg = dir.path().join("empty.dmg");
        let out = Command::new("hdiutil")
            .args(["create", "-quiet", "-volname", "FastyEmpty", "-srcfolder"])
            .arg(&src)
            .arg(&dmg)
            .output()
            .unwrap();
        assert!(out.status.success());
        assert!(unpack_dmg(&dmg, &dir.path().join("staging")).is_err());
    }
}
