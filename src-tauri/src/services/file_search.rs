// @author ygw
//! 文件搜索服务 — 基于 macOS Spotlight (mdfind)
//!
//! 优化要点：
//! 1. 使用 spawn + piped stdout 流式读取，读满 limit 行后立即 kill 子进程
//! 2. 限定搜索目录（用户主目录常用文件夹），避免全磁盘扫描
//! 3. 引入请求代数（generation），新请求自动取消旧的 mdfind 进程
//! 4. 最小查询长度 2 字符，避免过于宽泛的搜索

use crate::models::FileResult;
use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};

/// 全局请求代数计数器，用于取消过期的搜索请求
static FILE_SEARCH_GEN: AtomicU64 = AtomicU64::new(0);

/// 使用 mdfind 搜索本地文件（优化版）
///
/// # 参数
/// - `query`: 搜索关键词
/// - `limit`: 最多返回条数
///
/// # 返回值
/// 文件搜索结果列表
pub fn search_files(query: &str, limit: usize) -> Vec<FileResult> {
    let query = query.trim();
    if query.is_empty() || query.len() < 2 {
        return Vec::new();
    }

    // 递增代数，标记本次请求为最新
    let gen = FILE_SEARCH_GEN.fetch_add(1, Ordering::SeqCst) + 1;

    let start = std::time::Instant::now();
    log::debug!("文件搜索请求: query={query:?}, limit={limit}, gen={gen}");

    // 限定搜索范围到用户常用目录，大幅减少 Spotlight 工作量
    let home = std::env::var("HOME").unwrap_or_else(|_| "/Users".to_string());
    let search_dirs = [
        format!("{home}/Documents"),
        format!("{home}/Downloads"),
        format!("{home}/Desktop"),
        format!("{home}/Projects"),
        "/Applications".to_string(),
    ];

    // 构建 mdfind 命令：限定目录 + 文件名搜索
    let mut cmd = Command::new("mdfind");
    for dir in &search_dirs {
        let path = std::path::Path::new(dir);
        if path.exists() {
            cmd.arg("-onlyin").arg(dir);
        }
    }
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

    let stdout = match child.stdout.take() {
        Some(s) => s,
        None => {
            let _ = child.kill();
            return Vec::new();
        }
    };

    let reader = BufReader::new(stdout);
    let mut results = Vec::with_capacity(limit);

    for line in reader.lines() {
        // 检查是否已被新请求取代
        if FILE_SEARCH_GEN.load(Ordering::SeqCst) != gen {
            log::debug!("文件搜索被新请求取代，取消 gen={gen}");
            let _ = child.kill();
            let _ = child.wait();
            return Vec::new();
        }

        // 已读满 limit 条，提前终止
        if results.len() >= limit {
            break;
        }

        let line = match line {
            Ok(l) => l,
            Err(_) => continue,
        };

        let path = std::path::Path::new(&line);
        let name = match path.file_name().and_then(|n| n.to_str()) {
            Some(n) => n.to_string(),
            None => continue,
        };

        let file_type = if path.is_dir() {
            "folder".to_string()
        } else {
            "file".to_string()
        };

        // 延迟获取文件大小 — 仅对文件获取，目录跳过
        let size = if file_type == "file" {
            std::fs::metadata(path).ok().map(|m| m.len())
        } else {
            None
        };

        results.push(FileResult {
            name,
            path: line,
            file_type,
            size,
        });
    }

    // 确保子进程被终止（读满后 mdfind 可能还在运行）
    let _ = child.kill();
    let _ = child.wait();

    log::debug!(
        "文件搜索完成: 返回 {} 条结果，耗时 {:?} (gen={gen})",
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
        // macOS 系统通常存在 hosts 文件
        let results = search_files("hosts", 5);
        // 不强制要求有结果（CI 环境可能无 Spotlight 索引），但结构应合法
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
}
