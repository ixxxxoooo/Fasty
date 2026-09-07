// @author ixxxxoooo
//! 智能数据预览引擎 — 对选中文本与上下文做类型检测并生成即时预览
//!
//! 支持的检测类型：
//! - 时间戳（Unix 秒/毫秒）
//! - URL（网址检测与域名解析）
//! - 颜色（#hex / rgb() / hsl()）
//! - IP 地址（IPv4）
//! - JSON（结构化检测与格式化）
//! - 数学表达式（即时四则与函数求值）
//! - 邮箱（有效邮箱地址）
//! - 本地文件路径（绝对路径 / ~ 展开 / 存在性 / 大小检测）
//! - Base64 编码（实时解码明文预览）
//! - URL 编码（%XX 自动还原可读字符）
//! - JWT Token（Header 与 Payload 载荷解析）
//! - 代码片段（主流语言推断）
//! - 手机号码（格式化与脱敏）
//! - 单位与货币换算（MB/GB、kg/lb、°C/°F、汇率估算）
//! - 语言检测（中/英翻译候选）
//! - 纯文本兜底

use std::path::Path;
use std::sync::LazyLock;

use base64::prelude::*;
use chrono::{DateTime, Local, TimeZone};
use regex::Regex;
use serde::Serialize;

/// 智能预览结果（tagged union，前端按 type 字段区分渲染）
#[derive(Debug, Clone, Serialize, PartialEq)]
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
    /// 本地文件/目录路径
    FilePath {
        path: String,
        exists: bool,
        is_dir: bool,
        file_name: String,
        ext: String,
        file_size: Option<u64>,
    },
    /// Finder 选中文件
    FinderSelection {
        paths: Vec<String>,
        count: usize,
        summary: String,
    },
    /// Base64 编码文本
    Base64 {
        original: String,
        decoded: String,
        is_text: bool,
    },
    /// URL 编码字符
    UrlEncoded {
        original: String,
        decoded: String,
    },
    /// JWT Token 结构
    Jwt {
        token: String,
        header: String,
        payload: String,
        expired: Option<bool>,
    },
    /// 代码片段
    CodeSnippet {
        language: String,
        line_count: usize,
    },
    /// 手机号码
    PhoneNumber {
        original: String,
        formatted: String,
    },
    /// 单位/货币换算
    UnitConversion {
        from_val: f64,
        from_unit: String,
        conversions: Vec<String>,
    },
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

/// 手机号码正则（支持国内 11 位手机号，可选 +86 或空格分隔）
static RE_PHONE_CN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:\+?86\s*[- ]?)?(1[3-9]\d)\s*[- ]?(\d{4})\s*[- ]?(\d{4})$").unwrap()
});

/// URL 编码字符特征（包含形如 %20 或 %E4%BD%A0）
static RE_URL_ENCODED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(%[0-9a-fA-F]{2}){1,}").unwrap()
});

/// 常见单位与货币提取正则
static RE_UNIT_CONVERT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?i)([$¥€£])?\s*(\d+(?:\.\d+)?)\s*(mb|gb|tb|kb|kg|g|lb|oz|km|m|cm|mm|°c|°f|c|f|usd|cny|eur|jpy|gbp)?$").unwrap()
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

    // 1. 本地文件/路径检测（优先级高，防被其他正则吞）
    if let Some(p) = detect_file_path(text) {
        previews.push(p);
    }

    // 2. JWT Token（三段式结构）
    if let Some(p) = detect_jwt(text) {
        previews.push(p);
    }

    // 3. 时间戳
    if let Some(p) = detect_timestamp(text) {
        previews.push(p);
    }

    // 4. URL
    if let Some(p) = detect_url(text) {
        previews.push(p);
    }

    // 5. URL 编码字符（如 %E4%BD%A0%E5%A5%BD）
    if let Some(p) = detect_url_encoded(text) {
        previews.push(p);
    }

    // 6. Base64 编码
    if let Some(p) = detect_base64(text) {
        previews.push(p);
    }

    // 7. 颜色
    if let Some(p) = detect_color(text) {
        previews.push(p);
    }

    // 8. IP 地址
    if let Some(p) = detect_ip(text) {
        previews.push(p);
    }

    // 9. JSON
    if let Some(p) = detect_json(text) {
        previews.push(p);
    }

    // 10. 数学表达式
    if let Some(p) = detect_math(text) {
        previews.push(p);
    }

    // 11. 单位与货币换算
    if let Some(p) = detect_unit_conversion(text) {
        previews.push(p);
    }

    // 12. 手机号码
    if let Some(p) = detect_phone(text) {
        previews.push(p);
    }

    // 13. 邮箱
    if let Some(p) = detect_email(text) {
        previews.push(p);
    }

    // 14. 代码片段
    if let Some(p) = detect_code_snippet(text) {
        previews.push(p);
    }

    // 15. 翻译候选（中文或英文）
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

/// 检测本地文件路径（如 /Users/xxx, ~/Desktop, file:///...）
fn detect_file_path(text: &str) -> Option<SmartPreview> {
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

/// 检测 Base64 编码
fn detect_base64(text: &str) -> Option<SmartPreview> {
    let text = text.trim();
    if text.len() < 8 || text.len() > 8192 || text.contains('\n') || text.contains(' ') {
        return None;
    }

    // 排除全是纯数字、纯字母且短的内容，避免误判常见单词
    if text.chars().all(|c| c.is_ascii_alphabetic()) && text.len() < 16 {
        return None;
    }
    if text.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }

    // 解码尝试
    let decoded_bytes = BASE64_STANDARD
        .decode(text)
        .or_else(|_| BASE64_URL_SAFE_NO_PAD.decode(text))
        .ok()?;

    // 检查是否为有效 UTF-8 文本
    if let Ok(decoded_str) = String::from_utf8(decoded_bytes) {
        // 确保大部分字符为可打印字符
        let printable_count = decoded_str.chars().filter(|c| !c.is_control() || *c == '\n' || *c == '\t').count();
        if printable_count > 0 && printable_count * 100 / decoded_str.chars().count() > 85 {
            let truncated = if decoded_str.len() > 200 {
                format!("{}...", &decoded_str[..200])
            } else {
                decoded_str
            };
            return Some(SmartPreview::Base64 {
                original: text.to_string(),
                decoded: truncated,
                is_text: true,
            });
        }
    }

    None
}

/// 检测 URL 编码文本（%XX%XX）
fn detect_url_encoded(text: &str) -> Option<SmartPreview> {
    if !RE_URL_ENCODED.is_match(text) {
        return None;
    }

    if let Ok(decoded) = urlencoding::decode(text) {
        let decoded_str = decoded.to_string();
        if decoded_str != text && !decoded_str.is_empty() {
            return Some(SmartPreview::UrlEncoded {
                original: text.to_string(),
                decoded: decoded_str,
            });
        }
    }

    None
}

/// 检测 JWT Token
fn detect_jwt(text: &str) -> Option<SmartPreview> {
    let parts: Vec<&str> = text.split('.').collect();
    if parts.len() != 3 {
        return None;
    }

    // 尝试 base64 URL safe 解码第一段 (Header) 和第二段 (Payload)
    let header_bytes = BASE64_URL_SAFE_NO_PAD.decode(parts[0]).ok()?;
    let payload_bytes = BASE64_URL_SAFE_NO_PAD.decode(parts[1]).ok()?;

    let header_val: serde_json::Value = serde_json::from_slice(&header_bytes).ok()?;
    let payload_val: serde_json::Value = serde_json::from_slice(&payload_bytes).ok()?;

    let header_str = serde_json::to_string(&header_val).unwrap_or_default();
    let payload_str = serde_json::to_string(&payload_val).unwrap_or_default();

    // 检查过期时间 exp
    let expired = payload_val.get("exp").and_then(|exp| exp.as_i64()).map(|exp| {
        let now = Local::now().timestamp();
        exp < now
    });

    Some(SmartPreview::Jwt {
        token: text.to_string(),
        header: header_str,
        payload: payload_str,
        expired,
    })
}

/// 检测手机号码
fn detect_phone(text: &str) -> Option<SmartPreview> {
    let caps = RE_PHONE_CN.captures(text)?;
    let p1 = caps.get(1)?.as_str();
    let p2 = caps.get(2)?.as_str();
    let p3 = caps.get(3)?.as_str();

    let formatted = format!("{} {} {}", p1, p2, p3);
    Some(SmartPreview::PhoneNumber {
        original: text.to_string(),
        formatted,
    })
}

/// 检测单位与货币换算
fn detect_unit_conversion(text: &str) -> Option<SmartPreview> {
    let caps = RE_UNIT_CONVERT.captures(text.trim())?;

    let symbol = caps.get(1).map(|m| m.as_str()).unwrap_or("");
    let val_str = caps.get(2)?.as_str();
    let unit_str = caps.get(3).map(|m| m.as_str().to_lowercase()).unwrap_or_default();

    let val: f64 = val_str.parse().ok()?;
    let mut conversions = Vec::new();

    // 货币处理
    let currency_type = if symbol == "$" || unit_str == "usd" {
        "USD"
    } else if symbol == "¥" || unit_str == "cny" {
        "CNY"
    } else if symbol == "€" || unit_str == "eur" {
        "EUR"
    } else if symbol == "£" || unit_str == "gbp" {
        "GBP"
    } else {
        ""
    };

    if !currency_type.is_empty() {
        match currency_type {
            "USD" => {
                conversions.push(format!("≈ ¥{:.2} CNY", val * 7.23));
                conversions.push(format!("≈ €{:.2} EUR", val * 0.92));
            }
            "CNY" => {
                conversions.push(format!("≈ ${:.2} USD", val / 7.23));
                conversions.push(format!("≈ €{:.2} EUR", val / 7.85));
            }
            "EUR" => {
                conversions.push(format!("≈ ¥{:.2} CNY", val * 7.85));
                conversions.push(format!("≈ ${:.2} USD", val * 1.08));
            }
            _ => {}
        }
        if !conversions.is_empty() {
            return Some(SmartPreview::UnitConversion {
                from_val: val,
                from_unit: currency_type.to_string(),
                conversions,
            });
        }
    }

    // 存储容量与度量换算
    match unit_str.as_str() {
        "mb" => {
            conversions.push(format!("{:.2} GB", val / 1024.0));
            conversions.push(format!("{:.0} KB", val * 1024.0));
        }
        "gb" => {
            conversions.push(format!("{:.2} TB", val / 1024.0));
            conversions.push(format!("{:.0} MB", val * 1024.0));
        }
        "tb" => {
            conversions.push(format!("{:.0} GB", val * 1024.0));
        }
        "kg" => {
            conversions.push(format!("{:.2} 磅 (lb)", val * 2.20462));
            conversions.push(format!("{:.0} 克 (g)", val * 1000.0));
        }
        "lb" => {
            conversions.push(format!("{:.2} 千克 (kg)", val / 2.20462));
        }
        "°c" | "c" => {
            conversions.push(format!("{:.1} °F", val * 1.8 + 32.0));
        }
        "°f" | "f" => {
            conversions.push(format!("{:.1} °C", (val - 32.0) / 1.8));
        }
        "km" => {
            conversions.push(format!("{:.2} 英里 (mi)", val * 0.621371));
            conversions.push(format!("{:.0} 米 (m)", val * 1000.0));
        }
        _ => {}
    }

    if !conversions.is_empty() {
        Some(SmartPreview::UnitConversion {
            from_val: val,
            from_unit: unit_str.to_uppercase(),
            conversions,
        })
    } else {
        None
    }
}

/// 检测代码片段
fn detect_code_snippet(text: &str) -> Option<SmartPreview> {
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

/// 秒/毫秒时间戳的分界值：绝对值低于该值按秒处理（与前端 utils/time.ts 保持一致）
const TIMESTAMP_MILLIS_BOUND: i64 = 1_000_000_000_000;

/// 有效时间戳范围（秒）：1900-01-01 ~ 2200-12-31（UTC）
/// 覆盖负数（1970 前）与更早/更晚年份，同时排除明显非时间戳的数字
const TIMESTAMP_MIN_SECS: i64 = -2_208_988_800;
const TIMESTAMP_MAX_SECS: i64 = 7_289_620_799;

/// 时间戳最小绝对值（秒级）：低于该值视为普通数字而非时间戳，避免误判（如 999、短数字）
const TIMESTAMP_MIN_ABS: i64 = 1_000_000;

/// 检测时间戳（秒级 / 毫秒级 / 负数），与前端 utils/time.ts 解析规则对齐
fn detect_timestamp(text: &str) -> Option<SmartPreview> {
    let trimmed = text.trim();
    let num: i64 = trimmed.parse().ok()?;

    // 绝对值太小（如 999）不是时间戳，避免把普通数字误判
    if num.unsigned_abs() < TIMESTAMP_MIN_ABS as u64 {
        return None;
    }

    // 绝对值 >= 1e12 视为毫秒（约 2001-09 后），否则按秒处理（含负数）
    let ts_secs = if num.unsigned_abs() >= TIMESTAMP_MILLIS_BOUND as u64 {
        num / 1000
    } else {
        num
    };

    if !(TIMESTAMP_MIN_SECS..=TIMESTAMP_MAX_SECS).contains(&ts_secs) {
        return None;
    }

    let dt: DateTime<Local> = Local.timestamp_opt(ts_secs, 0).single()?;
    let formatted = dt.format("%Y-%m-%d %H:%M:%S").to_string();
    let relative = relative_time(ts_secs);

    Some(SmartPreview::Timestamp {
        original: trimmed.to_string(),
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
    if RE_HEX_COLOR.is_match(text) {
        let hex = normalize_hex(text);
        let rgb = hex_to_rgb_string(&hex);
        return Some(SmartPreview::Color {
            value: text.to_string(),
            hex,
            rgb,
        });
    }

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

    if let Some(caps) = RE_HSL_COLOR.captures(text) {
        let h: u16 = caps[1].parse().unwrap_or(0) % 360;
        let s: u8 = caps[2].parse().unwrap_or(0);
        let l: u8 = caps[3].parse().unwrap_or(0);
        let (r, g, b) = hsl_to_rgb(h, s, l);
        let hex = format!("#{:02x}{:02x}{:02x}", r, g, b);
        let rgb = format!("rgb({}, {}, {})", r, g, b);
        return Some(SmartPreview::Color {
            value: text.to_string(),
            hex,
            rgb,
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
        "rgb(0, 0, 0)".to_string()
    }
}

/// HSL 颜色转 RGB（h: 0-359, s: 0-100, l: 0-100）
fn hsl_to_rgb(h: u16, s: u8, l: u8) -> (u8, u8, u8) {
    let s = (s as f64) / 100.0;
    let l = (l as f64) / 100.0;
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let x = c * (1.0 - (((h as f64) / 60.0) % 2.0 - 1.0).abs());
    let m = l - c / 2.0;

    let (r, g, b) = match h {
        0..=59 => (c, x, 0.0),
        60..=119 => (x, c, 0.0),
        120..=179 => (0.0, c, x),
        180..=239 => (0.0, x, c),
        240..=299 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };

    (
        ((r + m) * 255.0).round() as u8,
        ((g + m) * 255.0).round() as u8,
        ((b + m) * 255.0).round() as u8,
    )
}

/// 检测 IPv4 地址
fn detect_ip(text: &str) -> Option<SmartPreview> {
    let caps = RE_IPV4.captures(text)?;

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
fn detect_math(text: &str) -> Option<SmartPreview> {
    if text.chars().all(|c| c.is_ascii_digit() || c == '.' || c == '-') {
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
    if text.len() < 4 {
        return None;
    }

    let total_chars = text.chars().filter(|c| !c.is_whitespace()).count();
    if total_chars == 0 {
        return None;
    }

    let english_chars = text
        .chars()
        .filter(|c| c.is_ascii_alphabetic())
        .count();
    let cjk_chars = text.chars().filter(|c| is_cjk(*c)).count();

    let en_ratio = english_chars as f64 / total_chars as f64;
    let cjk_ratio = cjk_chars as f64 / total_chars as f64;

    if en_ratio > 0.6 {
        return Some(SmartPreview::Translation {
            source: text.to_string(),
            detected_lang: "en".to_string(),
        });
    }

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
        '\u{4E00}'..='\u{9FFF}' |
        '\u{3400}'..='\u{4DBF}' |
        '\u{F900}'..='\u{FAFF}' |
        '\u{3000}'..='\u{303F}' |
        '\u{FF00}'..='\u{FFEF}'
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
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::Timestamp { .. })));
    }

    #[test]
    fn test_detect_url() {
        let previews = detect("https://www.example.com/path?q=1");
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::Url { .. })));
    }

    #[test]
    fn test_detect_hex_color() {
        let previews = detect("#ff6600");
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::Color { .. })));
    }

    #[test]
    fn test_detect_file_path() {
        let previews = detect("/System/Library");
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::FilePath { exists: true, .. })));
    }

    #[test]
    fn test_detect_base64() {
        let previews = detect("SGVsbG8gV29ybGQ=");
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::Base64 { decoded, .. } if decoded == "Hello World")));
    }

    #[test]
    fn test_detect_url_encoded() {
        let previews = detect("%E4%BD%A0%E5%A5%BD%E4%B8%96%E7%95%8C");
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::UrlEncoded { decoded, .. } if decoded == "你好世界")));
    }

    #[test]
    fn test_detect_phone() {
        let previews = detect("13800138000");
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::PhoneNumber { formatted, .. } if formatted == "138 0013 8000")));
    }

    #[test]
    fn test_detect_unit_conversion() {
        let previews = detect("1024MB");
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::UnitConversion { .. })));
    }

    #[test]
    fn test_detect_jwt() {
        let jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
        let previews = detect(jwt);
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::Jwt { .. })));
    }

    // ─── 补充：时间戳（毫秒级） ───

    #[test]
    fn test_detect_timestamp_millis() {
        // 13 位毫秒时间戳
        let previews = detect("1725609600000");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "应识别为毫秒时间戳"
        );
    }

    #[test]
    fn test_timestamp_future() {
        // 2030 年的合法秒级时间戳（约 1897523123，在检测范围 < 4_102_444_800 内）
        let previews = detect("1897523123");
        assert!(previews.iter().any(|p| match p {
            SmartPreview::Timestamp { relative, .. } => relative.contains("后"),
            _ => false,
        }), "未来时间戳的相对时间应含'后'");
    }

    // ─── 补充：邮箱 ───

    #[test]
    fn test_detect_email() {
        let previews = detect("hello@example.com");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Email { domain, .. } if domain == "example.com")),
            "应识别为 Email 且域名正确"
        );
    }

    #[test]
    fn test_detect_email_not_plain() {
        // 非邮箱不应产生 Email 类型
        let previews = detect("not-an-email");
        assert!(!previews.iter().any(|p| matches!(p, SmartPreview::Email { .. })));
    }

    // ─── 补充：IP 地址 ───

    #[test]
    fn test_detect_ipv4() {
        let previews = detect("192.168.1.1");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::IpAddress { version, .. } if version == "IPv4")),
            "应识别为 IPv4 地址"
        );
    }

    #[test]
    fn test_detect_ip_invalid_octet() {
        // 八位组超过 255 不应识别为 IP
        let previews = detect("999.1.1.1");
        assert!(!previews.iter().any(|p| matches!(p, SmartPreview::IpAddress { .. })));
    }

    // ─── 补充：JSON ───

    #[test]
    fn test_detect_json_object() {
        let json = r#"{"name":"Alice","age":30}"#;
        let previews = detect(json);
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Json { .. })),
            "应识别为 JSON 对象"
        );
    }

    #[test]
    fn test_detect_json_array() {
        let json = r#"[1, 2, 3]"#;
        let previews = detect(json);
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Json { .. })),
            "应识别为 JSON 数组"
        );
    }

    #[test]
    fn test_detect_json_invalid() {
        // 非 JSON 不应触发
        let previews = detect("{not valid json}");
        assert!(!previews.iter().any(|p| matches!(p, SmartPreview::Json { .. })));
    }

    // ─── 补充：数学表达式 ───

    #[test]
    fn test_detect_math_basic() {
        let previews = detect("3 * (4 + 5)");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::MathExpr { result, .. } if result == "27")),
            "3*(4+5) 应计算为 27"
        );
    }

    #[test]
    fn test_detect_math_float() {
        let previews = detect("1 / 3");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::MathExpr { .. })),
            "浮点除法应识别为数学表达式"
        );
    }

    #[test]
    fn test_detect_math_not_pure_number() {
        // 纯数字不是表达式
        let previews = detect("12345");
        assert!(!previews.iter().any(|p| matches!(p, SmartPreview::MathExpr { .. })));
    }

    // ─── 补充：颜色（rgb / hsl） ───

    #[test]
    fn test_detect_color_rgb() {
        let previews = detect("rgb(255, 128, 0)");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Color { hex, .. } if hex == "#ff8000")),
            "rgb(255,128,0) 应转为 #ff8000"
        );
    }

    #[test]
    fn test_detect_color_hsl() {
        let previews = detect("hsl(30, 100%, 50%)");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Color { .. })),
            "hsl() 颜色应被识别"
        );
    }

    #[test]
    fn test_detect_color_short_hex() {
        // #RGB 三位缩写应展开为 #RRGGBB
        let previews = detect("#f60");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Color { hex, .. } if hex == "#ff6600")),
            "#f60 应展开为 #ff6600"
        );
    }

    // ─── 补充：代码片段 ───

    #[test]
    fn test_detect_code_javascript() {
        let code = "const x = 1;\nconst y = 2;\nconsole.log(x + y);";
        let previews = detect(code);
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::CodeSnippet { language, .. } if language.contains("JavaScript"))),
            "应识别为 JavaScript/TypeScript 代码"
        );
    }

    #[test]
    fn test_detect_code_python() {
        let code = "def hello():\n    print('Hello World')\nhello()";
        let previews = detect(code);
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::CodeSnippet { language, .. } if language == "Python")),
            "应识别为 Python 代码"
        );
    }

    #[test]
    fn test_detect_code_sql() {
        let code = "SELECT * FROM users WHERE id = 1";
        let previews = detect(code);
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::CodeSnippet { language, .. } if language == "SQL")),
            "应识别为 SQL"
        );
    }

    #[test]
    fn test_detect_code_rust() {
        let code = "pub fn add(a: i32, b: i32) -> i32 {\n    a + b\n}";
        let previews = detect(code);
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::CodeSnippet { language, .. } if language == "Rust")),
            "应识别为 Rust 代码"
        );
    }

    // ─── 补充：翻译候选 ───

    #[test]
    fn test_detect_translation_english() {
        let previews = detect("The quick brown fox jumps over the lazy dog");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Translation { detected_lang, .. } if detected_lang == "en")),
            "英文长句应识别为 en 翻译候选"
        );
    }

    #[test]
    fn test_detect_translation_chinese() {
        let previews = detect("人工智能正在改变世界的方方面面");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Translation { detected_lang, .. } if detected_lang == "zh")),
            "中文句子应识别为 zh 翻译候选"
        );
    }

    // ─── 补充：单位换算（货币 / 温度） ───

    #[test]
    fn test_detect_unit_usd() {
        let previews = detect("$100");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::UnitConversion { from_unit, .. } if from_unit == "USD")),
            "美元符号应触发货币换算"
        );
    }

    #[test]
    fn test_detect_unit_celsius() {
        let previews = detect("100°C");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::UnitConversion { conversions, .. } if conversions.iter().any(|c| c.contains("212.0 °F")))),
            "100°C 应换算为 212.0°F"
        );
    }

    #[test]
    fn test_detect_unit_km() {
        let previews = detect("10km");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::UnitConversion { .. })),
            "10km 应触发距离换算"
        );
    }

    // ─── 补充：PlainText 兜底 ───

    #[test]
    fn test_detect_plain_text_fallback() {
        // 纯小数字（不在时间戳范围，不含运算符，不含路径/URL/邮箱特征）
        // 999 → 不是时间戳（< 1_000_000_000），不是数学表达式（无运算符），兜底为 PlainText
        let previews = detect("999");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::PlainText { .. })),
            "不在任何识别范围内的纯数字应兜底为 PlainText"
        );
    }

    #[test]
    fn test_detect_empty_text() {
        let previews = detect("   ");
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::PlainText { char_count: 0, .. })));
    }

    // ─── 补充：文件路径变体 ───

    #[test]
    fn test_detect_file_path_home_tilde() {
        let previews = detect("~/Desktop");
        // 路径以 ~/ 开头且为标准格式，应被识别（无论是否实际存在）
        assert!(previews.iter().any(|p| matches!(p, SmartPreview::FilePath { .. })));
    }

    #[test]
    fn test_detect_file_path_not_exist() {
        let previews = detect("/nonexistent/definitely/fake/path");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::FilePath { exists: false, .. })),
            "不存在的绝对路径仍应识别，但 exists 为 false"
        );
    }

    // ─── 补充：URL 协议变体 ───

    #[test]
    fn test_detect_url_http() {
        let previews = detect("http://insecure.example.com");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Url { protocol, .. } if protocol == "http")),
            "http 协议应被正确识别"
        );
    }

    #[test]
    fn test_detect_url_no_match_plain_domain() {
        // 无协议前缀的域名不识别为 URL
        let previews = detect("example.com");
        assert!(!previews.iter().any(|p| matches!(p, SmartPreview::Url { .. })));
    }

    // ─── 补充：手机号变体 ───

    #[test]
    fn test_detect_phone_with_country_code() {
        let previews = detect("+8613800138000");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::PhoneNumber { .. })),
            "+86 国际格式手机号应被识别"
        );
    }

    // ─── 补充：时间戳边界（负数 / 更早年份 / 毫秒 / 超出范围） ───

    #[test]
    fn test_detect_timestamp_negative() {
        // 负数秒级时间戳（1970 前），绝对值足够大
        let previews = detect("-2208988800");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "负数时间戳（1900 年）应被识别"
        );
    }

    #[test]
    fn test_detect_timestamp_early_year() {
        // 1940 年附近的秒级时间戳（10 位，约 9.4e8，绝对值 >= 1e9）
        let previews = detect("-946771200");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "较早年份的秒级时间戳应被识别"
        );
    }

    #[test]
    fn test_detect_timestamp_late_year() {
        // 2130 年附近的毫秒级时间戳（13 位）
        let previews = detect("5050000000000");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "较晚年份的毫秒级时间戳应被识别"
        );
    }

    #[test]
    fn test_detect_timestamp_out_of_range() {
        // 超出 1900~2200 范围的大数字不应识别为时间戳（如手机号 13800138000 → 2408 年）
        let previews = detect("13800138000");
        assert!(
            !previews.iter().any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "超出合理范围的大数字不应识别为时间戳"
        );
    }

    #[test]
    fn test_detect_timestamp_too_small() {
        // 过小的数字（如 999）不应识别为时间戳，兜底为 PlainText
        let previews = detect("999");
        assert!(
            !previews.iter().any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "过小的数字不应识别为时间戳"
        );
    }

    // ─── 补充：HSL 颜色真实转换 ───

    #[test]
    fn test_detect_color_hsl_converts_hex() {
        // hsl(30, 100%, 50%) 应转换为 #ff8000
        let previews = detect("hsl(30, 100%, 50%)");
        assert!(
            previews.iter().any(|p| matches!(p, SmartPreview::Color { hex, .. } if hex == "#ff8000")),
            "hsl(30,100%,50%) 应转换为 #ff8000"
        );
    }
}
