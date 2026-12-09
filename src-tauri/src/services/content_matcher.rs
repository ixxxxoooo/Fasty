// @author ixxxxoooo
//! 统一内容匹配模块 — 合并 plugin_manager 和 search_engine 中的重复匹配逻辑
//!
//! 预编译 regex 缓存，避免每次匹配都重新编译正则表达式。
//! 支持 regex / over / img / files / window 五种匹配类型。

use crate::services::lock_util::LockRecover;
use crate::models::CmdMatcher;
use regex::Regex;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

/// 全局 regex 缓存单例
static REGEX_CACHE: OnceLock<Mutex<HashMap<String, Option<Regex>>>> = OnceLock::new();

/// 获取或创建缓存的正则表达式
///
/// # 参数
/// - `pattern`: 正则表达式字符串
///
/// # 返回值
/// 编译成功返回 Some(Regex)，失败返回 None（已缓存失败结果，避免重复编译）
fn get_cached_regex(pattern: &str) -> Option<Regex> {
    let cache = REGEX_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    let mut cache = cache.lock_or_recover();

    if let Some(entry) = cache.get(pattern) {
        return entry.clone();
    }

    let result = Regex::new(pattern).ok();
    cache.insert(pattern.to_string(), result.clone());
    result
}

/// 判断文本是否匹配指定内容规则（支持 regex/over/img/files 类型）
///
/// # 参数
/// - `text`: 要匹配的文本内容
/// - `matcher`: 匹配规则（来自 plugin.json 的 FeatureCmd::Matcher）
///
/// # 返回值
/// 匹配成功返回 true
pub fn matches_content(text: &str, matcher: &CmdMatcher) -> bool {
    match matcher.match_type.as_str() {
        "regex" => matches_regex(text, matcher),
        "over" => matches_over(text, matcher),
        "img" => matches_image(text),
        "files" => matches_file_path(text, matcher),
        _ => false,
    }
}

/// 正则表达式匹配（使用预编译缓存）
fn matches_regex(text: &str, matcher: &CmdMatcher) -> bool {
    let pattern = matcher.match_pattern.as_pattern();
    if pattern.is_empty() {
        return false;
    }
    if !check_length(text, matcher) {
        return false;
    }
    match get_cached_regex(pattern) {
        Some(re) => re.is_match(text),
        None => false,
    }
}

/// 泛文本匹配（over 类型 — 任意文本，长度/排除约束）
fn matches_over(text: &str, matcher: &CmdMatcher) -> bool {
    if !check_length(text, matcher) {
        return false;
    }
    if let Some(ref exclude) = matcher.exclude {
        if let Some(re) = get_cached_regex(exclude) {
            return !re.is_match(text);
        }
    }
    true
}

/// 图片内容匹配
fn matches_image(text: &str) -> bool {
    text.starts_with("data:image/")
        || text.ends_with(".png")
        || text.ends_with(".jpg")
        || text.ends_with(".jpeg")
        || text.ends_with(".gif")
        || text.ends_with(".webp")
        || text.ends_with(".svg")
}

/// 文件路径匹配
fn matches_file_path(text: &str, matcher: &CmdMatcher) -> bool {
    let path = std::path::Path::new(text);
    if !path.exists() {
        return false;
    }
    if let Some(ref ft) = matcher.file_type {
        match ft.as_str() {
            "file" if !path.is_file() => return false,
            "directory" if !path.is_dir() => return false,
            _ => {}
        }
    }
    if let Some(ref exts) = matcher.extensions {
        if let Some(ext) = path.extension() {
            let ext_str = ext.to_string_lossy().to_lowercase();
            return exts.iter().any(|e| e.to_lowercase() == ext_str);
        }
        return false;
    }
    true
}

/// 检查文本长度约束
fn check_length(text: &str, matcher: &CmdMatcher) -> bool {
    if let Some(min) = matcher.min_length {
        if text.len() < min {
            return false;
        }
    }
    if let Some(max) = matcher.max_length {
        if text.len() > max {
            return false;
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{CmdMatcher, MatchField};

    fn make_matcher(match_type: &str, pattern: &str) -> CmdMatcher {
        CmdMatcher {
            match_type: match_type.to_string(),
            label: "test".to_string(),
            match_pattern: MatchField::Pattern(pattern.to_string()),
            min_length: None,
            max_length: None,
            exclude: None,
            file_type: None,
            extensions: None,
        }
    }

    #[test]
    fn test_regex_match_json() {
        let matcher = make_matcher("regex", r#"^\s*[\{\[]"#);
        assert!(matches_content(r#"{"key": "value"}"#, &matcher));
        assert!(!matches_content("hello world", &matcher));
    }

    #[test]
    fn test_regex_cache_reuse() {
        let matcher = make_matcher("regex", r"\d+");
        // 调用两次验证缓存命中
        assert!(matches_content("123", &matcher));
        assert!(matches_content("456", &matcher));
        assert!(!matches_content("abc", &matcher));
    }

    #[test]
    fn test_over_match_with_min_length() {
        let mut matcher = make_matcher("over", "");
        matcher.min_length = Some(5);
        assert!(!matches_content("hi", &matcher));
        assert!(matches_content("hello world", &matcher));
    }

    #[test]
    fn test_over_match_with_exclude() {
        let mut matcher = make_matcher("over", "");
        matcher.exclude = Some(r"^\d+$".to_string());
        assert!(!matches_content("12345", &matcher));
        assert!(matches_content("hello", &matcher));
    }

    #[test]
    fn test_image_match() {
        let matcher = make_matcher("img", "");
        assert!(matches_content("photo.png", &matcher));
        assert!(matches_content("data:image/png;base64,...", &matcher));
        assert!(!matches_content("document.pdf", &matcher));
    }

    #[test]
    fn test_empty_pattern_regex() {
        // 空正则模式不应匹配任何内容
        let matcher = make_matcher("regex", "");
        assert!(!matches_content("anything", &matcher));
    }

    #[test]
    fn test_invalid_regex_pattern() {
        // 无效正则编译失败，应安全返回 false
        let matcher = make_matcher("regex", "[invalid");
        assert!(!matches_content("test", &matcher));
    }

    #[test]
    fn test_max_length_constraint() {
        // max_length 约束应同时作用于 over 类型
        let mut matcher = make_matcher("over", "");
        matcher.max_length = Some(5);
        assert!(matches_content("hi", &matcher));
        assert!(!matches_content("hello world is long", &matcher));
    }

    #[test]
    fn test_regex_min_length_rejects_short_latin_word() {
        // 词典「查询英文单词」内容匹配：单/双字母输入不应触发内容推荐，避免抢占应用/插件关键词结果
        let mut matcher = make_matcher("regex", r"^[a-zA-Z\s'-]{1,50}$");
        matcher.min_length = Some(3);
        matcher.max_length = Some(50);
        assert!(!matches_content("d", &matcher));
        assert!(!matches_content("do", &matcher));
        assert!(matches_content("dog", &matcher));
    }
}
