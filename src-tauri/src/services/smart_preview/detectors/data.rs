// @author ixxxxoooo
//! JSON / 数学表达式 / 纯文本兜底检测

use crate::services::smart_preview::types::SmartPreview;

/// 检测 JSON
pub fn detect_json(text: &str) -> Option<SmartPreview> {
    if !(text.starts_with('{') || text.starts_with('[')) {
        return None;
    }

    let value: serde_json::Value = serde_json::from_str(text).ok()?;
    let formatted = serde_json::to_string_pretty(&value).unwrap_or_else(|_| text.to_string());
    let line_count = formatted.lines().count();

    let formatted = if formatted.len() > 500 {
        let truncated: String = formatted.chars().take(500).collect();
        format!("{}...", truncated)
    } else {
        formatted
    };

    Some(SmartPreview::Json {
        formatted,
        line_count,
    })
}

/// 检测数学表达式
pub fn detect_math(text: &str) -> Option<SmartPreview> {
    if text
        .chars()
        .all(|c| c.is_ascii_digit() || c == '.' || c == '-')
    {
        return None;
    }

    let has_operator = text
        .chars()
        .any(|c| matches!(c, '+' | '-' | '*' | '/' | '^' | '(' | ')' | '%'));
    if !has_operator {
        return None;
    }

    match meval::eval_str(text) {
        Ok(result) => {
            let result_str = if result == result.floor() && result.abs() < 1e15 {
                format!("{}", result as i64)
            } else {
                format!("{:.6}", result)
                    .trim_end_matches('0')
                    .trim_end_matches('.')
                    .to_string()
            };

            Some(SmartPreview::MathExpr {
                expr: text.to_string(),
                result: result_str,
            })
        }
        Err(_) => None,
    }
}

/// 纯文本摘要（兜底预览）
pub fn plain_text_summary(text: &str) -> SmartPreview {
    let char_count = text.chars().count();
    let word_count = text.split_whitespace().count();
    let summary = if char_count > 100 {
        let truncated: String = text.chars().take(100).collect();
        format!("{}...", truncated)
    } else {
        text.to_string()
    };

    SmartPreview::PlainText {
        summary,
        char_count,
        word_count,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::smart_preview::detect;

    #[test]
    fn test_detect_json_object() {
        let json = r#"{"name":"Alice","age":30}"#;
        let previews = detect(json);
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::Json { .. })),
            "应识别为 JSON 对象"
        );
    }

    #[test]
    fn test_detect_json_array() {
        let json = r#"[1, 2, 3]"#;
        let previews = detect(json);
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::Json { .. })),
            "应识别为 JSON 数组"
        );
    }

    #[test]
    fn test_detect_json_invalid() {
        // 非 JSON 不应触发
        let previews = detect("{not valid json}");
        assert!(!previews
            .iter()
            .any(|p| matches!(p, SmartPreview::Json { .. })));
    }

    #[test]
    fn test_detect_math_basic() {
        let previews = detect("3 * (4 + 5)");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::MathExpr { result, .. } if result == "27")),
            "3*(4+5) 应计算为 27"
        );
    }

    #[test]
    fn test_detect_math_float() {
        let previews = detect("1 / 3");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::MathExpr { .. })),
            "浮点除法应识别为数学表达式"
        );
    }

    #[test]
    fn test_detect_math_not_pure_number() {
        // 纯数字不是表达式
        let previews = detect("12345");
        assert!(!previews
            .iter()
            .any(|p| matches!(p, SmartPreview::MathExpr { .. })));
    }

    #[test]
    fn test_detect_plain_text_fallback() {
        // 纯小数字（不在时间戳范围，不含运算符，不含路径/URL/邮箱特征）
        // 999 → 不是时间戳（< 1_000_000_000），不是数学表达式（无运算符），兜底为 PlainText
        let previews = detect("999");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::PlainText { .. })),
            "不在任何识别范围内的纯数字应兜底为 PlainText"
        );
    }

    #[test]
    fn test_detect_empty_text() {
        let previews = detect("   ");
        assert!(previews
            .iter()
            .any(|p| matches!(p, SmartPreview::PlainText { char_count: 0, .. })));
    }
}
