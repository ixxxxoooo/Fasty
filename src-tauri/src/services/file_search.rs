// @author ixxxxoooo
//! 文件搜索服务 — 基于 macOS Spotlight (mdfind)
//!
//! 高性能策略（对齐 Alfred / Raycast 思路）：
//! 1. 防抖 + 最小查询长度交给前端；此处再校验 ≥2
//! 2. 请求代数取消：新请求立刻 kill 旧 mdfind
//! 3. 硬超时（默认 280ms）：超时杀进程，返回已收集结果，避免 UI 卡死
//! 4. 读满 limit 提前终止
//! 5. 不做逐文件 metadata / is_dir（Spotlight 结果路径已足够；stat 是卡顿主因）
//! 6. 限定常用目录，避免全盘扫描

use crate::models::FileResult;
use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

/// 全局请求代数计数器，用于取消过期的搜索请求
static FILE_SEARCH_GEN: AtomicU64 = AtomicU64::new(0);

/// 单次 mdfind 硬超时（毫秒）— 超过则杀进程返回已有结果
const SEARCH_TIMEOUT_MS: u64 = 280;

/// 判断是否为应用目录、.app 应用包及其内部文件或系统目录（防止与应用搜索重复）
pub fn is_app_or_system_path(path_str: &str, home: &str) -> bool {
    let lower = path_str.to_lowercase();

    if path_str.starts_with("/Applications")
        || path_str.starts_with("/System")
        || path_str.starts_with("/Library")
        || (!home.is_empty() && path_str.starts_with(&format!("{home}/Applications")))
        || (!home.is_empty() && path_str.starts_with(&format!("{home}/Library")))
    {
        return true;
    }

    if lower.ends_with(".app") || lower.contains(".app/") {
        return true;
    }

    if lower.contains("/.trash/") {
        return true;
    }

    false
}

/// 从路径快速推断类型（不访问磁盘）
fn infer_file_type(path: &str) -> String {
    // Spotlight 目录结果通常无尾随斜杠；用「无明显扩展名且路径段不像文件」启发式成本高，
    // 这里统一标为 file，前端用图标区分即可。真正需要文件夹时可用 path 再判断。
    let name = std::path::Path::new(path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("");
    if name.contains('.') {
        "file".to_string()
    } else {
        // 无扩展名：可能是文件夹或无后缀文件，标 folder 更利于展示（错标可接受）
        "folder".to_string()
    }
}

/// 使用 mdfind 搜索本地文件（高性能版）
///
/// # 参数
/// - `query`: 搜索关键词
/// - `limit`: 最多返回条数
///
/// # 返回值
/// 文件搜索结果列表
pub fn search_files(query: &str, limit: usize) -> Vec<FileResult> {
    let query = query.trim();
    // 至少 2 字符；前端建议 ≥3 再触发以降低噪音
    if query.is_empty() || query.chars().count() < 2 {
        return Vec::new();
    }

    let gen = FILE_SEARCH_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let start = Instant::now();
    let deadline = start + Duration::from_millis(SEARCH_TIMEOUT_MS);
    log::debug!("文件搜索请求: query={query:?}, limit={limit}, gen={gen}");

    let home = std::env::var("HOME").unwrap_or_else(|_| "/Users".to_string());
    let search_dirs = [
        format!("{home}/Documents"),
        format!("{home}/Downloads"),
        format!("{home}/Desktop"),
        format!("{home}/Projects"),
    ];

    // 使用单次 -onlyin 到 $HOME，再在结果侧过滤目录，比多个 -onlyin 更稳；
    // 但全 HOME 可能慢。保持多 onlyin 常用目录 + 名称匹配。
    let mut cmd = Command::new("mdfind");
    let mut has_onlyin = false;
    for dir in &search_dirs {
        if std::path::Path::new(dir).exists() {
            cmd.arg("-onlyin").arg(dir);
            has_onlyin = true;
        }
    }
    if !has_onlyin {
        cmd.arg("-onlyin").arg(&home);
    }

    // 文件名匹配（比全属性检索快）
    cmd.arg("-name").arg(query);
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::null());

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            log::error!("mdfind 启动失败: {e}");
            return Vec::new();
        }
    };

    let child_id = child.id();
    // 超时守护线程：到期 kill，避免 BufReader 永久阻塞
    let timeout_gen = gen;
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(SEARCH_TIMEOUT_MS + 20));
        if FILE_SEARCH_GEN.load(Ordering::SeqCst) == timeout_gen {
            let _ = Command::new("kill")
                .arg("-TERM")
                .arg(child_id.to_string())
                .status();
        }
    });

    let stdout = match child.stdout.take() {
        Some(s) => s,
        None => {
            let _ = child.kill();
            return Vec::new();
        }
    };

    let reader = BufReader::with_capacity(8 * 1024, stdout);
    let mut results = Vec::with_capacity(limit.min(32));

    for line in reader.lines() {
        if FILE_SEARCH_GEN.load(Ordering::SeqCst) != gen {
            log::debug!("文件搜索被新请求取代，取消 gen={gen}");
            let _ = child.kill();
            let _ = child.wait();
            return Vec::new();
        }

        if Instant::now() >= deadline {
            log::debug!("文件搜索超时，返回已收集 {} 条 gen={gen}", results.len());
            break;
        }

        if results.len() >= limit {
            break;
        }

        let line = match line {
            Ok(l) => l,
            Err(_) => continue,
        };

        if line.is_empty() || is_app_or_system_path(&line, &home) {
            continue;
        }

        let name = match std::path::Path::new(&line)
            .file_name()
            .and_then(|n| n.to_str())
        {
            Some(n) => n.to_string(),
            None => continue,
        };

        results.push(FileResult {
            name,
            path: line.clone(),
            file_type: infer_file_type(&line),
            size: None, // 不在热路径做 metadata，避免卡顿
        });
    }

    let _ = child.kill();
    let _ = child.wait();

    log::debug!(
        "文件搜索完成: 返回 {} 条，耗时 {:?} (gen={gen})",
        results.len(),
        start.elapsed()
    );

    results
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_empty_query_returns_empty() {
        assert!(search_files("", 10).is_empty());
        assert!(search_files(" ", 10).is_empty());
    }

    #[test]
    fn test_short_query_returns_empty() {
        assert!(search_files("a", 10).is_empty());
    }

    #[test]
    fn test_search_common_file() {
        let results = search_files("hosts", 5);
        for r in &results {
            assert!(!r.name.is_empty());
            assert!(!r.path.is_empty());
            assert!(r.file_type == "file" || r.file_type == "folder");
        }
    }

    #[test]
    fn test_limit_respected() {
        let results = search_files("test", 3);
        assert!(results.len() <= 3);
    }

    #[test]
    fn test_is_app_or_system_path() {
        let home = "/Users/test";
        assert!(is_app_or_system_path("/Applications/Safari.app", home));
        assert!(is_app_or_system_path(
            "/Users/test/Downloads/WeChat.app/Contents/Info.plist",
            home
        ));
        assert!(!is_app_or_system_path(
            "/Users/test/Documents/my_app_doc.docx",
            home
        ));
        assert!(!is_app_or_system_path(
            "/Users/test/Projects/my-app/src/index.ts",
            home
        ));
    }

    #[test]
    fn test_file_search_excludes_apps() {
        let results = search_files("app", 10);
        for r in &results {
            assert!(!r.path.starts_with("/Applications"));
            assert!(!r.path.starts_with("/System"));
            assert!(!r.path.to_lowercase().ends_with(".app"));
            assert!(!r.path.to_lowercase().contains(".app/"));
        }
    }
}
