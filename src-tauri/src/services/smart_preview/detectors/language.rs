// @author ixxxxoooo
//! 代码片段与语言检测

use crate::services::smart_preview::types::SmartPreview;

/// 检测代码片段
pub fn detect_code_snippet(text: &str) -> Option<SmartPreview> {
    let lines: Vec<&str> = text.lines().collect();

    // SQL 关键词优先检测，不受行数与长度限制
    if (text.contains("SELECT ") || text.contains("select "))
        && (text.contains(" FROM ") || text.contains(" from "))
    {
        return Some(SmartPreview::CodeSnippet {
            language: "SQL".to_string(),
            line_count: lines.len(),
        });
    }

    // 其余语言：需至少两行或字符数达 40，避免短语误判
    if lines.len() < 2 && text.len() < 40 {
        return None;
    }

    let mut lang = "";

    if text.contains("import React")
        || text.contains("export default")
        || text.contains("const ")
        || text.contains("function(")
        || text.contains("=> {")
    {
        lang = "JavaScript / TypeScript";
    } else if (text.contains("def ") && text.contains(':')) || text.contains("print(") {
        lang = "Python";
    } else if text.contains("fn ") || text.contains("pub fn ") || text.contains("impl ") {
        lang = "Rust";
    } else if text.starts_with("<!DOCTYPE") || (text.contains("<html") && text.contains("</html>")) {
        lang = "HTML";
    }

    if !lang.is_empty() {
        Some(SmartPreview::CodeSnippet {
            language: lang.to_string(),
            line_count: lines.len(),
        })
    } else {
        None
    }
}

/// 检测语言类型（用于词典即时查词与翻译候选）
pub fn detect(text: &str) -> Option<SmartPreview> {
    let trimmed = text.trim();
    if trimmed.len() < 2 {
        return None;
    }

    // 1. 优先检测是否为英文单词/短词组（高响应速度查词）
    let is_possible_word = trimmed.len() <= 40
        && trimmed
            .chars()
            .all(|c| c.is_ascii_alphabetic() || c == '\'' || c == '-' || c == ' ');
    if is_possible_word {
        if let Some(entry) = crate::services::dictionary::lookup(trimmed) {
            return Some(SmartPreview::Dictionary {
                word: trimmed.to_string(),
                phonetic: entry.phonetic,
                definition: entry.definition,
            });
        }
    }

    // 2. 常规句子翻译检测（长度至少为 4）
    if trimmed.len() < 4 {
        return None;
    }

    let total_chars = trimmed.chars().filter(|c| !c.is_whitespace()).count();
    if total_chars == 0 {
        return None;
    }

    let english_chars = trimmed
        .chars()
        .filter(|c| c.is_ascii_alphabetic())
        .count();
    let cjk_chars = trimmed.chars().filter(|c| is_cjk(*c)).count();

    let en_ratio = english_chars as f64 / total_chars as f64;
    let cjk_ratio = cjk_chars as f64 / total_chars as f64;

    if en_ratio > 0.6 {
        return Some(SmartPreview::Translation {
            source: trimmed.to_string(),
            detected_lang: "en".to_string(),
        });
    }

    if cjk_ratio > 0.6 {
        return Some(SmartPreview::Translation {
            source: trimmed.to_string(),
            detected_lang: "zh".to_string(),
        });
    }

    None
}

/// 判断是否为 CJK 字符
fn is_cjk(c: char) -> bool {
    matches!(c,
        '\u{4E00}'..='\u{9FFF}' |
        '\u{3400}'..='\u{4DBF}' |
        '\u{F900}'..='\u{FAFF}' |
        '\u{3000}'..='\u{303F}' |
        '\u{FF00}'..='\u{FFEF}'
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::smart_preview::detect;

    #[test]
    fn test_detect_code_javascript() {
        let code = "const x = 1;\nconst y = 2;\nconsole.log(x + y);";
        let previews = detect(code);
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::CodeSnippet { language, .. }
                    if language.contains("JavaScript"))
            ),
            "应识别为 JavaScript/TypeScript 代码"
        );
    }

    #[test]
    fn test_detect_code_python() {
        let code = "def hello():\n    print('Hello World')\nhello()";
        let previews = detect(code);
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::CodeSnippet { language, .. } if language == "Python")
            ),
            "应识别为 Python 代码"
        );
    }

    #[test]
    fn test_detect_code_sql() {
        let code = "SELECT * FROM users WHERE id = 1";
        let previews = detect(code);
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::CodeSnippet { language, .. } if language == "SQL")
            ),
            "应识别为 SQL"
        );
    }

    #[test]
    fn test_detect_code_rust() {
        let code = "pub fn add(a: i32, b: i32) -> i32 {\n    a + b\n}";
        let previews = detect(code);
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::CodeSnippet { language, .. } if language == "Rust")
            ),
            "应识别为 Rust 代码"
        );
    }

    #[test]
    fn test_detect_translation_english() {
        let previews = detect("The quick brown fox jumps over the lazy dog");
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::Translation { detected_lang, .. } if detected_lang == "en")
            ),
            "英文长句应识别为 en 翻译候选"
        );
    }

    #[test]
    fn test_detect_translation_chinese() {
        let previews = detect("人工智能正在改变世界的方方面面");
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::Translation { detected_lang, .. } if detected_lang == "zh")
            ),
            "中文句子应识别为 zh 翻译候选"
        );
    }

    #[test]
    fn test_detect_dictionary_word() {
        let previews = detect("database");
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::Dictionary { ref word, ref definition, .. } if word == "database" && definition.contains("数据库"))
            ),
            "单个英文单词 database 应被识别为 Dictionary"
        );
    }
}
