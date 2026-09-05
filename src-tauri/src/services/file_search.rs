// @author ygw
//! 文件搜索服务 — 基于 macOS Spotlight (mdfind)

use crate::models::FileResult;
use std::process::Command;

/// 使用 mdfind 搜索本地文件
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

    let start = std::time::Instant::now();
    log::info!("文件搜索请求: query={query:?}, limit={limit}");

    let output = Command::new("mdfind").arg("-name").arg(query).output();

    let results = match output {
        Ok(output) => {
            if !output.status.success() {
                log::warn!(
                    "mdfind 返回非零状态: {}",
                    String::from_utf8_lossy(&output.stderr)
                );
            }

            let stdout = String::from_utf8_lossy(&output.stdout);
            stdout
                .lines()
                .take(limit)
                .filter_map(|line| {
                    let path = std::path::Path::new(line);
                    let name = path.file_name()?.to_str()?.to_string();
                    let file_type = if path.is_dir() {
                        "folder".to_string()
                    } else {
                        "file".to_string()
                    };
                    let size = std::fs::metadata(path).ok().map(|m| m.len());

                    Some(FileResult {
                        name,
                        path: line.to_string(),
                        file_type,
                        size,
                    })
                })
                .collect()
        }
        Err(e) => {
            log::error!("mdfind 执行失败: {e}");
            Vec::new()
        }
    };

    log::info!(
        "文件搜索完成: 返回 {} 条结果，耗时 {:?}",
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
}
