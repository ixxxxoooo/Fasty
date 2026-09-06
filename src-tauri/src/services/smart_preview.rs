// @author ixxxxoooo
//! 智能数据预览引擎 — 对选中文本做类型检测并生成即时预览
//!
//! 支持的检测类型：
//! - 时间戳（Unix 秒/毫秒）
//! - URL
//! - 颜色（#hex / rgb() / hsl()）
//! - IP 地址（IPv4）
//! - JSON
//! - 数学表达式
//! - 邮箱
//! - 语言检测（中/英/日等）
//! - 纯文本兜底

use chrono::{DateTime, Local, TimeZone};
use regex::Regex;
use serde::Serialize;
use std::sync::LazyLock;

/// 智能预览结果（tagged union，前端按 type 字段区分渲染）
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type")]
pub enum SmartPreview {
    /// 时间戳预览
    Timestamp {
        original: String,
        formatted: String,
        relative: String,
    },
    /// URL 预览
    Url {
        url: String,
        domain: String,
        protocol: String,
    },
    /// 颜色预览
    Color {
        value: String,
        hex: String,
        rgb: String,
    },
    /// IP 地址预览
    IpAddress { ip: String, version: String },
    /// JSON 预览
    Json {
        formatted: String,
        line_count: usize,
    },
    /// 数学表达式预览
    MathExpr { expr: String, result: String },
    /// 邮箱预览
    Email { email: String, domain: String },
    /// 翻译候选（需前端异步调用 AI 翻译）
    Translation {
        source: String,
        detected_lang: String,
    },
    /// 纯文本摘要（兜底）
    PlainText {
        summary: String,
        char_count: usize,
        word_count: usize,
    },
}

// ─── 预编译正则表达式 ───

/// URL 正则
static RE_URL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(https?|ftp)://[^\s/$.?#].[^\s]*$").unwrap());

/// IPv4 正则
static RE_IPV4: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$").unwrap()
});

/// 邮箱正则
static RE_EMAIL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$").unwrap());

/// 十六进制颜色正则（#RGB / #RRGGBB / #RRGGBBAA）
static RE_HEX_COLOR: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$").unwrap());

/// rgb() 颜色正则
static RE_RGB_COLOR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(,\s*[\d.]+\s*)?\)$")
        .unwrap()
});

/// hsl() 颜色正则
static RE_HSL_COLOR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^hsla?\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*(,\s*[\d.]+\s*)?\)$",
    )
    .unwrap()
});

// ─── 主入口 ───

/// 检测文本类型并生成预览数据
///
/// 返回所有匹配的预览类型（一段文本可能同时是 URL + 英文翻译候选）
pub fn detect(text: &str) -> Vec<SmartPreview> {
    let text = text.trim();
    if text.is_empty() {
        return vec![SmartPreview::PlainText {
            summary: String::new(),
            char_count: 0,
            word_count: 0,
        }];
    }

    let mut previews = vec![];

    // 按优先级逐一检测
    if let Some(p) = detect_timestamp(text) {
        previews.push(p);
    }
    if let Some(p) = detect_url(text) {
        previews.push(p);
    }
    if let Some(p) = detect_color(text) {
        previews.push(p);
    }
    if let Some(p) = detect_ip(text) {
        previews.push(p);
    }
    if let Some(p) = detect_json(text) {
        previews.push(p);
    }
    if let Some(p) = detect_math(text) {
        previews.push(p);
    }
    if let Some(p) = detect_email(text) {
        previews.push(p);
    }
    if let Some(p) = detect_language(text) {
        previews.push(p);
    }

    // 兜底：如果没有任何匹配，返回纯文本摘要
    if previews.is_empty() {
        previews.push(plain_text_summary(text));
    }

    previews
}

// ─── 各类型检测函数 ───

/// 检测时间戳（10 位秒级 / 13 位毫秒级）
fn detect_timestamp(text: &str) -> Option<SmartPreview> {
    // 纯数字才考虑
    let num: i64 = text.parse().ok()?;

    // 10 位：秒级时间戳（1970-01-01 ~ 2100-01-01 范围）
    let (ts_secs, _ts_millis) = if (1_000_000_000..=4_102_444_800).contains(&num) {
        (num, num * 1000)
    } else if (1_000_000_000_000..=4_102_444_800_000).contains(&num) {
        // 13 位：毫秒级时间戳
        (num / 1000, num)
    } else {
        return None;
    };

    let dt: DateTime<Local> = Local.timestamp_opt(ts_secs, 0).single()?;
    let formatted = dt.format("%Y-%m-%d %H:%M:%S").to_string();
    let relative = relative_time(ts_secs);

    Some(SmartPreview::Timestamp {
        original: text.to_string(),
        formatted,
        relative,
    })
}

/// 计算相对时间描述
fn relative_time(ts_secs: i64) -> String {
    let now = Local::now().timestamp();
    let diff = now - ts_secs;

    if diff < 0 {
        let abs_diff = -diff;
        if abs_diff < 60 {
            return format!("{}秒后", abs_diff);
        } else if abs_diff < 3600 {
            return format!("{}分钟后", abs_diff / 60);
        } else if abs_diff < 86400 {
            return format!("{}小时后", abs_diff / 3600);
        } else {
            return format!("{}天后", abs_diff / 86400);
        }
    }

    if diff < 60 {
        format!("{}秒前", diff)
    } else if diff < 3600 {
        format!("{}分钟前", diff / 60)
    } else if diff < 86400 {
        format!("{}小时前", diff / 3600)
    } else if diff < 2592000 {
        format!("{}天前", diff / 86400)
    } else if diff < 31536000 {
        format!("{}个月前", diff / 2592000)
    } else {
        format!("{}年前", diff / 31536000)
    }
}

/// 检测 URL
fn detect_url(text: &str) -> Option<SmartPreview> {
    if !RE_URL.is_match(text) {
        return None;
    }

    let protocol = if text.starts_with("https://") {
        "https"
    } else if text.starts_with("http://") {
        "http"
    } else {
        "ftp"
    };

    // 提取域名
    let domain = text
        .split("://")
        .nth(1)
        .and_then(|s| s.split('/').next())
        .and_then(|s| s.split(':').next())
        .unwrap_or(text)
        .to_string();

    Some(SmartPreview::Url {
        url: text.to_string(),
        domain,
        protocol: protocol.to_string(),
    })
}

/// 检测颜色（#hex / rgb() / hsl()）
fn detect_color(text: &str) -> Option<SmartPreview> {
    // #hex 颜色
    if RE_HEX_COLOR.is_match(text) {
        let hex = normalize_hex(text);
        let rgb = hex_to_rgb_string(&hex);
        return Some(SmartPreview::Color {
            value: text.to_string(),
            hex,
            rgb,
        });
    }

    // rgb() / rgba()
    if let Some(caps) = RE_RGB_COLOR.captures(text) {
        let r: u8 = caps[1].parse().unwrap_or(0);
        let g: u8 = caps[2].parse().unwrap_or(0);
        let b: u8 = caps[3].parse().unwrap_or(0);
        let hex = format!("#{:02x}{:02x}{:02x}", r, g, b);
        let rgb = format!("rgb({}, {}, {})", r, g, b);
        return Some(SmartPreview::Color {
            value: text.to_string(),
            hex,
            rgb,
        });
    }

    // hsl() / hsla()
    if RE_HSL_COLOR.is_match(text) {
        return Some(SmartPreview::Color {
            value: text.to_string(),
            hex: text.to_string(),
            rgb: text.to_string(),
        });
    }

    None
}

/// 标准化 hex 颜色（#RGB → #RRGGBB）
fn normalize_hex(hex: &str) -> String {
    let hex = hex.trim_start_matches('#');
    if hex.len() == 3 {
        let chars: Vec<char> = hex.chars().collect();
        format!(
            "#{0}{0}{1}{1}{2}{2}",
            chars[0], chars[1], chars[2]
        )
    } else {
        format!("#{}", &hex[..6.min(hex.len())])
    }
}

/// 十六进制转 rgb 字符串
fn hex_to_rgb_string(hex: &str) -> String {
    let hex = hex.trim_start_matches('#');
    if hex.len() >= 6 {
        let r = u8::from_str_radix(&hex[0..2], 16).unwrap_or(0);
        let g = u8::from_str_radix(&hex[2..4], 16).unwrap_or(0);
        let b = u8::from_str_radix(&hex[4..6], 16).unwrap_or(0);
        format!("rgb({}, {}, {})", r, g, b)
    } else {
        format!("rgb(0, 0, 0)")
    }
}

/// 检测 IPv4 地址
fn detect_ip(text: &str) -> Option<SmartPreview> {
    let caps = RE_IPV4.captures(text)?;

    // 验证每个数段 0-255
    for i in 1..=4 {
        let n: u16 = caps[i].parse().ok()?;
        if n > 255 {
            return None;
        }
    }

    Some(SmartPreview::IpAddress {
        ip: text.to_string(),
        version: "IPv4".to_string(),
    })
}

/// 检测 JSON
fn detect_json(text: &str) -> Option<SmartPreview> {
    if !(text.starts_with('{') || text.starts_with('[')) {
        return None;
    }

    // 尝试解析
    let value: serde_json::Value = serde_json::from_str(text).ok()?;

    // 格式化输出（限制长度）
    let formatted = serde_json::to_string_pretty(&value).unwrap_or_else(|_| text.to_string());
    let line_count = formatted.lines().count();

    // 截断过长的 JSON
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
fn detect_math(text: &str) -> Option<SmartPreview> {
    // 排除纯数字（已被时间戳检测处理）
    if text.chars().all(|c| c.is_ascii_digit() || c == '.' || c == '-') {
        return None;
    }

    // 检查是否包含数学运算符
    let has_operator = text
        .chars()
        .any(|c| matches!(c, '+' | '-' | '*' | '/' | '^' | '(' | ')' | '%'));
    if !has_operator {
        return None;
    }

    // 使用 meval 求值
    match meval::eval_str(text) {
        Ok(result) => {
            // 格式化结果（避免过多小数位）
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

/// 检测邮箱
fn detect_email(text: &str) -> Option<SmartPreview> {
    if !RE_EMAIL.is_match(text) {
        return None;
    }

    let domain = text.split('@').nth(1).unwrap_or("").to_string();

    Some(SmartPreview::Email {
        email: text.to_string(),
        domain,
    })
}

/// 检测语言类型（用于翻译候选）
fn detect_language(text: &str) -> Option<SmartPreview> {
    // 文本太短不做翻译
    if text.len() < 4 {
        return None;
    }

    let total_chars = text.chars().filter(|c| !c.is_whitespace()).count();
    if total_chars == 0 {
        return None;
    }

    // 统计各语言字符比例
    let english_chars = text
        .chars()
        .filter(|c| c.is_ascii_alphabetic())
        .count();
    let cjk_chars = text.chars().filter(|c| is_cjk(*c)).count();

    let en_ratio = english_chars as f64 / total_chars as f64;
    let cjk_ratio = cjk_chars as f64 / total_chars as f64;

    // 英文占比 > 60% → 标记为英文翻译候选
    if en_ratio > 0.6 {
        return Some(SmartPreview::Translation {
            source: text.to_string(),
            detected_lang: "en".to_string(),
        });
    }

    // 中文占比 > 60% → 标记为中文翻译候选（可翻译为英文）
    if cjk_ratio > 0.6 {
        return Some(SmartPreview::Translation {
            source: text.to_string(),
            detected_lang: "zh".to_string(),
        });
    }

    None
}

/// 判断是否为 CJK 字符
fn is_cjk(c: char) -> bool {
    matches!(c,
        '\u{4E00}'..='\u{9FFF}' |   // CJK 基本区
        '\u{3400}'..='\u{4DBF}' |   // CJK 扩展 A
        '\u{F900}'..='\u{FAFF}' |   // CJK 兼容
        '\u{3000}'..='\u{303F}' |   // CJK 标点
        '\u{FF00}'..='\u{FFEF}'     // 全角字符
    )
}

/// 纯文本摘要（兜底预览）
fn plain_text_summary(text: &str) -> SmartPreview {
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

    #[test]
    fn test_detect_timestamp_seconds() {
        let previews = detect("1725609600");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "应检测到时间戳"
        );
    }

    #[test]
    fn test_detect_timestamp_millis() {
        let previews = detect("1725609600000");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "应检测到毫秒时间戳"
        );
    }

    #[test]
    fn test_detect_url() {
        let previews = detect("https://www.example.com/path?q=1");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Url { .. })),
            "应检测到 URL"
        );
    }

    #[test]
    fn test_detect_hex_color() {
        let previews = detect("#ff6600");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Color { .. })),
            "应检测到颜色"
        );
    }

    #[test]
    fn test_detect_rgb_color() {
        let previews = detect("rgb(255, 102, 0)");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Color { .. })),
            "应检测到 rgb 颜色"
        );
    }

    #[test]
    fn test_detect_ip() {
        let previews = detect("192.168.1.1");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::IpAddress { .. })),
            "应检测到 IP 地址"
        );
    }

    #[test]
    fn test_detect_json() {
        let previews = detect(r#"{"name":"test","value":42}"#);
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Json { .. })),
            "应检测到 JSON"
        );
    }

    #[test]
    fn test_detect_math() {
        let previews = detect("2 + 3 * 4");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::MathExpr { .. })),
            "应检测到数学表达式"
        );
    }

    #[test]
    fn test_detect_email() {
        let previews = detect("user@example.com");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Email { .. })),
            "应检测到邮箱"
        );
    }

    #[test]
    fn test_detect_english() {
        let previews = detect("Hello world this is a test sentence");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Translation { detected_lang, .. } if detected_lang == "en")),
            "应检测到英文"
        );
    }

    #[test]
    fn test_detect_chinese() {
        let previews = detect("这是一段中文测试文本");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Translation { detected_lang, .. } if detected_lang == "zh")),
            "应检测到中文"
        );
    }

    #[test]
    fn test_plain_text_fallback() {
        let previews = detect("abc");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::PlainText { .. })),
            "短文本应兜底为纯文本"
        );
    }
}
