// @author ixxxxoooo
//! 文件系统 API — 为插件提供文件读写能力

use crate::error::AppResult;
use crate::services::path_guard::{guard_path, AccessKind};
use crate::services::permission_guard::require_permission;
use serde::{Deserialize, Serialize};

/// 文件元数据
#[derive(Debug, Serialize, Deserialize)]
pub struct FileMetadata {
    /// 文件大小（字节）
    pub size: u64,
    /// 是否目录
    pub is_dir: bool,
    /// 是否文件
    pub is_file: bool,
    /// 是否只读
    pub readonly: bool,
    /// 最后修改时间（ISO 8601）
    pub modified: Option<String>,
    /// 创建时间（ISO 8601）
    pub created: Option<String>,
}

/// 目录项
#[derive(Debug, Serialize, Deserialize)]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_file: bool,
    pub size: u64,
}

/// 读取文件内容（文本）
#[tauri::command]
pub async fn read_file(path: String, plugin_id: Option<String>) -> AppResult<String> {
    require_permission(plugin_id.as_deref(), "fs.read")?;
    let path = guard_path(plugin_id.as_deref(), &path, AccessKind::Read)?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        std::fs::read_to_string(&path).map_err(|e| format!("读取文件失败: {e}"))
    })
    .await
    .map_err(|e| format!("读取文件任务失败: {e}"))??)
}

/// 写入文件内容
#[tauri::command]
pub async fn write_file(path: String, content: String, plugin_id: Option<String>) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "fs.write")?;
    let path = guard_path(plugin_id.as_deref(), &path, AccessKind::Write)?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        std::fs::write(&path, content).map_err(|e| format!("写入文件失败: {e}"))
    })
    .await
    .map_err(|e| format!("写入文件任务失败: {e}"))??)
}

/// 读取目录列表
#[tauri::command]
pub async fn read_dir(path: String, plugin_id: Option<String>) -> AppResult<Vec<DirEntry>> {
    require_permission(plugin_id.as_deref(), "fs.read")?;
    let path = guard_path(plugin_id.as_deref(), &path, AccessKind::Read)?;
    tauri::async_runtime::spawn_blocking(move || {
        let entries = std::fs::read_dir(&path).map_err(|e| format!("读取目录失败: {e}"))?;
        let mut result = Vec::new();
        for entry in entries {
            let entry = entry.map_err(|e| format!("读取目录项失败: {e}"))?;
            let metadata = entry
                .metadata()
                .map_err(|e| format!("获取元数据失败: {e}"))?;
            result.push(DirEntry {
                name: entry.file_name().to_string_lossy().to_string(),
                path: entry.path().to_string_lossy().to_string(),
                is_dir: metadata.is_dir(),
                is_file: metadata.is_file(),
                size: metadata.len(),
            });
        }
        Ok(result)
    })
    .await
    .map_err(|e| format!("读取目录任务失败: {e}"))?
}

/// 检查文件是否存在
#[tauri::command]
pub async fn file_exists(path: String, plugin_id: Option<String>) -> AppResult<bool> {
    require_permission(plugin_id.as_deref(), "fs.read")?;
    let path = guard_path(plugin_id.as_deref(), &path, AccessKind::Read)?;
    Ok(std::path::Path::new(&path).exists())
}

/// 获取文件元数据（大小、类型、修改时间等）
#[tauri::command]
pub async fn file_metadata(path: String, plugin_id: Option<String>) -> AppResult<FileMetadata> {
    require_permission(plugin_id.as_deref(), "fs.read")?;
    let path = guard_path(plugin_id.as_deref(), &path, AccessKind::Read)?;
    tauri::async_runtime::spawn_blocking(move || {
        let metadata = std::fs::metadata(&path).map_err(|e| format!("获取文件元数据失败: {e}"))?;
        let modified = metadata.modified().ok().and_then(|t| {
            let duration = t.duration_since(std::time::UNIX_EPOCH).ok()?;
            let dt = chrono::DateTime::from_timestamp(duration.as_secs() as i64, 0)?;
            Some(dt.to_rfc3339())
        });
        let created = metadata.created().ok().and_then(|t| {
            let duration = t.duration_since(std::time::UNIX_EPOCH).ok()?;
            let dt = chrono::DateTime::from_timestamp(duration.as_secs() as i64, 0)?;
            Some(dt.to_rfc3339())
        });
        Ok(FileMetadata {
            size: metadata.len(),
            is_dir: metadata.is_dir(),
            is_file: metadata.is_file(),
            readonly: metadata.permissions().readonly(),
            modified,
            created,
        })
    })
    .await
    .map_err(|e| format!("获取元数据任务失败: {e}"))?
}

/// 重命名/移动文件或目录
///
/// @requires fs.write
#[tauri::command]
pub async fn fs_rename(from: String, to: String, plugin_id: Option<String>) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "fs.write")?;
    let from = guard_path(plugin_id.as_deref(), &from, AccessKind::Write)?;
    let to = guard_path(plugin_id.as_deref(), &to, AccessKind::Write)?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        std::fs::rename(&from, &to).map_err(|e| format!("重命名失败: {e}"))
    })
    .await
    .map_err(|e| format!("重命名任务失败: {e}"))??)
}

/// 复制文件（不支持目录，目录请用 fs_copy_dir）
///
/// @requires fs.write
#[tauri::command]
pub async fn fs_copy(from: String, to: String, plugin_id: Option<String>) -> AppResult<u64> {
    require_permission(plugin_id.as_deref(), "fs.write")?;
    let from = guard_path(plugin_id.as_deref(), &from, AccessKind::Read)?;
    let to = guard_path(plugin_id.as_deref(), &to, AccessKind::Write)?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        std::fs::copy(&from, &to).map_err(|e| format!("复制文件失败: {e}"))
    })
    .await
    .map_err(|e| format!("复制任务失败: {e}"))??)
}

/// 删除文件或空目录
///
/// @requires fs.write
#[tauri::command]
pub async fn fs_delete(path: String, plugin_id: Option<String>) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "fs.write")?;
    let path = guard_path(plugin_id.as_deref(), &path, AccessKind::Write)?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        let p = std::path::Path::new(&path);
        if p.is_dir() {
            std::fs::remove_dir_all(p).map_err(|e| format!("删除目录失败: {e}"))
        } else {
            std::fs::remove_file(p).map_err(|e| format!("删除文件失败: {e}"))
        }
    })
    .await
    .map_err(|e| format!("删除任务失败: {e}"))??)
}

/// 创建目录（支持递归创建）
///
/// @requires fs.write
#[tauri::command]
pub async fn fs_mkdir(
    path: String,
    recursive: Option<bool>,
    plugin_id: Option<String>,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "fs.write")?;
    let path = guard_path(plugin_id.as_deref(), &path, AccessKind::Write)?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        if recursive.unwrap_or(true) {
            std::fs::create_dir_all(&path).map_err(|e| format!("创建目录失败: {e}"))
        } else {
            std::fs::create_dir(&path).map_err(|e| format!("创建目录失败: {e}"))
        }
    })
    .await
    .map_err(|e| format!("创建目录任务失败: {e}"))??)
}

/// 写入二进制文件（base64 输入）
///
/// @requires fs.write
#[tauri::command]
pub async fn fs_write_binary(
    path: String,
    base64_data: String,
    plugin_id: Option<String>,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "fs.write")?;
    let path = guard_path(plugin_id.as_deref(), &path, AccessKind::Write)?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        use base64::Engine;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(&base64_data)
            .map_err(|e| format!("Base64 解码失败: {e}"))?;
        std::fs::write(&path, bytes).map_err(|e| format!("写入二进制文件失败: {e}"))
    })
    .await
    .map_err(|e| format!("写入二进制任务失败: {e}"))??)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn test_read_write_file() {
        let dir = tempfile::tempdir().expect("创建临时目录失败");
        let path = dir.path().join("test.txt").to_string_lossy().to_string();
        tauri::async_runtime::block_on(write_file(path.clone(), "Hello Fasty".to_string(), None))
            .expect("写入失败");
        let content = tauri::async_runtime::block_on(read_file(path, None)).expect("读取失败");
        assert_eq!(content, "Hello Fasty");
    }

    #[test]
    fn test_file_exists() {
        let dir = tempfile::tempdir().expect("创建临时目录失败");
        let path = dir.path().join("exists.txt");
        std::fs::File::create(&path).expect("创建文件失败");
        assert!(tauri::async_runtime::block_on(file_exists(
            path.to_string_lossy().to_string(),
            None
        ))
        .unwrap());
        assert!(!tauri::async_runtime::block_on(file_exists(
            "/tmp/nonexistent_fasty_test_xyz.txt".to_string(),
            None
        ))
        .unwrap());
    }

    #[test]
    fn test_read_dir() {
        let dir = tempfile::tempdir().expect("创建临时目录失败");
        let _f1 = std::fs::File::create(dir.path().join("a.txt")).unwrap();
        let _f2 = std::fs::File::create(dir.path().join("b.txt")).unwrap();
        std::fs::create_dir(dir.path().join("subdir")).unwrap();
        let entries = tauri::async_runtime::block_on(read_dir(
            dir.path().to_string_lossy().to_string(),
            None,
        ))
        .expect("读取目录失败");
        assert_eq!(entries.len(), 3);
        assert_eq!(entries.iter().filter(|e| e.is_file).count(), 2);
        assert_eq!(entries.iter().filter(|e| e.is_dir).count(), 1);
    }

    #[test]
    fn test_file_metadata() {
        let dir = tempfile::tempdir().expect("创建临时目录失败");
        let path = dir.path().join("meta.txt");
        let mut f = std::fs::File::create(&path).unwrap();
        f.write_all(b"hello").unwrap();
        let meta =
            tauri::async_runtime::block_on(file_metadata(path.to_string_lossy().to_string(), None))
                .expect("获取元数据失败");
        assert_eq!(meta.size, 5);
        assert!(meta.is_file);
        assert!(!meta.is_dir);
    }

    #[test]
    fn test_read_nonexistent_file() {
        let result = tauri::async_runtime::block_on(read_file(
            "/tmp/nonexistent_fasty_file_xyz.txt".to_string(),
            None,
        ));
        assert!(result.is_err());
    }
}
