// @author ixxxxoooo
//! 本地文件路径检测

use crate::services::smart_preview::types::SmartPreview;
use std::path::Path;

/// 检测本地文件路径（如 /Users/xxx, ~/Desktop, file:///...）
pub fn detect(text: &str) -> Option<SmartPreview> {
    if text.contains('\n') || text.len() > 1024 {
        return None;
    }

    let raw_path = if let Some(stripped) = text.strip_prefix("file://") {
        stripped
    } else {
        text
    };

    let is_likely_path = raw_path.starts_with('/')
        || raw_path.starts_with("~/")
        || raw_path.starts_with("./")
        || (raw_path.contains('/') && !raw_path.contains("://") && !raw_path.contains(' '));

    if !is_likely_path {
        return None;
    }

    // 展开 ~ 符号为用户主目录
    let expanded = if raw_path.starts_with("~/") {
        if let Some(home) = dirs::home_dir() {
            home.join(&raw_path[2..]).to_string_lossy().to_string()
        } else {
            raw_path.to_string()
        }
    } else {
        raw_path.to_string()
    };

    let path_obj = Path::new(&expanded);
    let exists = path_obj.exists();
    let is_dir = path_obj.is_dir();

    let file_name = path_obj
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(raw_path)
        .to_string();

    let ext = path_obj
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let file_size = if exists && !is_dir {
        path_obj.metadata().ok().map(|m| m.len())
    } else {
        None
    };

    // 如果路径存在，或者是标准绝对路径格式，则认定为文件路径
    if exists || raw_path.starts_with('/') || raw_path.starts_with("~/") {
        Some(SmartPreview::FilePath {
            path: expanded,
            exists,
            is_dir,
            file_name,
            ext,
            file_size,
        })
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::smart_preview::detect;

    #[test]
    fn test_detect_file_path() {
        let previews = detect("/System/Library");
        assert!(previews
            .iter()
            .any(|p| matches!(p, SmartPreview::FilePath { exists: true, .. })));
    }

    #[test]
    fn test_detect_file_path_home_tilde() {
        let previews = detect("~/Desktop");
        // 路径以 ~/ 开头且为标准格式，应被识别（无论是否实际存在）
        assert!(previews
            .iter()
            .any(|p| matches!(p, SmartPreview::FilePath { .. })));
    }

    #[test]
    fn test_detect_file_path_not_exist() {
        let previews = detect("/nonexistent/definitely/fake/path");
        assert!(
            previews.iter().any(|p| matches!(
                p,
                SmartPreview::FilePath { exists: false, .. }
            )),
            "不存在的绝对路径仍应识别，但 exists 为 false"
        );
    }
}
