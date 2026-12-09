// @author ixxxxoooo
//! 内置工具服务：JSON 格式化、时间戳转换、计算器

use crate::error::AppResult;
use crate::models::ToolResult;
use chrono::{DateTime, Local, NaiveDateTime, TimeZone, Utc};
use serde_json::Value;

// ==================== JSON 工具 ====================

/// 格式化 JSON 字符串
pub fn format_json(input: &str, indent: usize) -> ToolResult {
    match serde_json::from_str::<Value>(input.trim()) {
        Ok(value) => match serde_json::to_string_pretty(&value) {
            Ok(mut formatted) => {
                if indent != 2 {
                    formatted = reindent_json(&formatted, indent);
                }
                ToolResult::ok(formatted)
            }
            Err(e) => ToolResult::err(format!("序列化失败: {e}")),
        },
        Err(e) => ToolResult::err(format_json_error(&e)),
    }
}

/// 压缩 JSON 字符串
pub fn minify_json(input: &str) -> ToolResult {
    match serde_json::from_str::<Value>(input.trim()) {
        Ok(value) => match serde_json::to_string(&value) {
            Ok(minified) => ToolResult::ok(minified),
            Err(e) => ToolResult::err(format!("序列化失败: {e}")),
        },
        Err(e) => ToolResult::err(format_json_error(&e)),
    }
}

/// 格式化 JSON 解析错误信息，包含位置
fn format_json_error(error: &serde_json::Error) -> String {
    format!(
        "JSON 解析错误: {} (行 {}, 列 {})",
        error,
        error.line(),
        error.column()
    )
}

/// 按指定缩进重新格式化 JSON
fn reindent_json(pretty: &str, indent: usize) -> String {
    let spaces: String = " ".repeat(indent);
    let mut result = String::new();
    let mut depth: usize = 0;

    for line in pretty.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('}') || trimmed.starts_with(']') {
            depth = depth.saturating_sub(1);
        }
        result.push_str(&spaces.repeat(depth));
        result.push_str(trimmed);
        result.push('\n');
        if trimmed.ends_with('{') || trimmed.ends_with('[') {
            depth += 1;
        }
    }

    result.trim_end().to_string()
}

// ==================== 时间戳工具 ====================

/// 时间戳转日期字符串
pub fn timestamp_to_date(timestamp: i64, format: &str) -> ToolResult {
    let (secs, nsecs) = normalize_timestamp(timestamp);

    match Utc.timestamp_opt(secs, nsecs) {
        chrono::LocalResult::Single(dt) => {
            let formatted = dt.format(format).to_string();
            ToolResult::ok(formatted)
        }
        chrono::LocalResult::None => ToolResult::err("时间戳超出有效范围"),
        chrono::LocalResult::Ambiguous(a, _) => {
            ToolResult::ok(a.format(format).to_string())
        }
    }
}

/// 日期字符串转时间戳
pub fn date_to_timestamp(date_str: &str) -> ToolResult {
    let trimmed = date_str.trim();

    // 尝试解析为纯数字时间戳
    if let Ok(ts) = trimmed.parse::<i64>() {
        return ToolResult::ok(ts.to_string());
    }

    // 常见日期格式
    let formats = [
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%dT%H:%M:%S",
        "%Y-%m-%dT%H:%M:%SZ",
        "%Y-%m-%d %H:%M:%S%.f",
        "%Y-%m-%dT%H:%M:%S%.f",
        "%Y-%m-%d",
    ];

    for fmt in &formats {
        if let Ok(naive) = NaiveDateTime::parse_from_str(trimmed, fmt) {
            let dt: DateTime<Utc> = Utc.from_utc_datetime(&naive);
            return ToolResult::ok(dt.timestamp().to_string());
        }
    }

    // 尝试 RFC3339
    if let Ok(dt) = DateTime::parse_from_rfc3339(trimmed) {
        return ToolResult::ok(dt.timestamp().to_string());
    }

    ToolResult::err(format!("无法解析日期: {trimmed}"))
}

/// 获取当前时间戳（秒和毫秒）
pub fn get_current_timestamp() -> ToolResult {
    let now = Local::now();
    let secs = now.timestamp();
    let millis = now.timestamp_millis();
    ToolResult::ok(format!(
        "{{\"seconds\": {secs}, \"milliseconds\": {millis}}}"
    ))
}

/// 将时间戳规范化为秒和纳秒（支持秒级和毫秒级）
fn normalize_timestamp(timestamp: i64) -> (i64, u32) {
    if timestamp.abs() > 1_000_000_000_000 {
        // 毫秒级时间戳
        let secs = timestamp / 1000;
        let millis = timestamp % 1000;
        (secs, (millis * 1_000_000) as u32)
    } else {
        (timestamp, 0)
    }
}

// ==================== 计算器 ====================

/// 计算数学表达式
pub fn calculate(expression: &str) -> ToolResult {
    let expr = expression.trim();
    if expr.is_empty() {
        return ToolResult::err("表达式不能为空");
    }

    let mut parser = ExpressionParser::new(expr);
    match parser.parse_expression() {
        Ok(result) => {
            if parser.has_remaining() {
                return ToolResult::err(format!(
                    "表达式解析未完成，剩余: {}",
                    parser.remaining()
                ));
            }
            ToolResult::ok(format_number(result))
        }
        Err(e) => ToolResult::err(e),
    }
}

/// 格式化数字输出，去除多余小数位
fn format_number(n: f64) -> String {
    if (n - n.round()).abs() < f64::EPSILON {
        format!("{}", n.round() as i64)
    } else {
        format!("{n}")
    }
}

/// 简单表达式解析器，支持 +、-、*、/、()、^ 和小数
struct ExpressionParser<'a> {
    input: &'a str,
    pos: usize,
}

impl<'a> ExpressionParser<'a> {
    fn new(input: &'a str) -> Self {
        Self { input, pos: 0 }
    }

    fn has_remaining(&self) -> bool {
        self.peek().is_some()
    }

    fn remaining(&self) -> &str {
        self.input[self.pos..].trim()
    }

    fn peek(&self) -> Option<char> {
        self.input[self.pos..].chars().next()
    }

    fn advance(&mut self) {
        if let Some(c) = self.peek() {
            self.pos += c.len_utf8();
        }
    }

    fn skip_whitespace(&mut self) {
        while let Some(c) = self.peek() {
            if c.is_whitespace() {
                self.advance();
            } else {
                break;
            }
        }
    }

    /// 解析表达式（加减法层级）
    fn parse_expression(&mut self) -> AppResult<f64> {
        let mut result = self.parse_term()?;
        loop {
            self.skip_whitespace();
            match self.peek() {
                Some('+') => {
                    self.advance();
                    result += self.parse_term()?;
                }
                Some('-') => {
                    self.advance();
                    result -= self.parse_term()?;
                }
                _ => break,
            }
        }
        Ok(result)
    }

    /// 解析项（乘除法层级）
    fn parse_term(&mut self) -> AppResult<f64> {
        let mut result = self.parse_power()?;
        loop {
            self.skip_whitespace();
            match self.peek() {
                Some('*') => {
                    self.advance();
                    result *= self.parse_power()?;
                }
                Some('/') => {
                    self.advance();
                    let divisor = self.parse_power()?;
                    if divisor.abs() < f64::EPSILON {
                        return Err("除零错误".to_string().into());
                    }
                    result /= divisor;
                }
                _ => break,
            }
        }
        Ok(result)
    }

    /// 解析幂运算
    fn parse_power(&mut self) -> AppResult<f64> {
        let mut result = self.parse_unary()?;
        self.skip_whitespace();
        if self.peek() == Some('^') {
            self.advance();
            let exponent = self.parse_power()?;
            result = result.powf(exponent);
        }
        Ok(result)
    }

    /// 解析一元运算
    fn parse_unary(&mut self) -> AppResult<f64> {
        self.skip_whitespace();
        match self.peek() {
            Some('+') => {
                self.advance();
                self.parse_unary()
            }
            Some('-') => {
                self.advance();
                Ok(-self.parse_unary()?)
            }
            Some('(') => {
                self.advance();
                let result = self.parse_expression()?;
                self.skip_whitespace();
                if self.peek() != Some(')') {
                    return Err("缺少右括号 ')'".into());
                }
                self.advance();
                Ok(result)
            }
            Some(c) if c.is_ascii_digit() || c == '.' => self.parse_number(),
            _ => Err(format!("意外的字符: {:?}", self.peek()).into()),
        }
    }

    /// 解析数字
    fn parse_number(&mut self) -> AppResult<f64> {
        self.skip_whitespace();
        let start = self.pos;
        let mut has_dot = false;

        while let Some(c) = self.peek() {
            if c.is_ascii_digit() {
                self.advance();
            } else if c == '.' && !has_dot {
                has_dot = true;
                self.advance();
            } else {
                break;
            }
        }

        if start == self.pos {
            return Err("期望数字".to_string().into());
        }

        Ok(self.input[start..self.pos]
            .parse::<f64>()
            .map_err(|e| format!("无效数字: {e}"))?)
    }
}

// ==================== Base64 工具 ====================

use base64::{engine::general_purpose::STANDARD, Engine as _};

/// Base64 编码
pub fn base64_encode(input: &str) -> ToolResult {
    ToolResult::ok(STANDARD.encode(input.as_bytes()))
}

/// Base64 解码
pub fn base64_decode(input: &str) -> ToolResult {
    match STANDARD.decode(input.trim()) {
        Ok(bytes) => match String::from_utf8(bytes) {
            Ok(s) => ToolResult::ok(s),
            Err(e) => ToolResult::ok(format!("[二进制数据 {} 字节]", e.as_bytes().len())),
        },
        Err(e) => ToolResult::err(format!("Base64 解码失败: {e}")),
    }
}

// ========================= Hash 计算 =========================

use std::io::Write;

/// 计算文本的多种 Hash 值
///
/// @param input 待计算文本
/// @param algorithm Hash 算法：md5 / sha1 / sha256 / sha512
pub fn compute_hash(input: &str, algorithm: &str) -> ToolResult {
    use std::process::Command;

    // macOS 使用 shasum 和 md5 命令
    let result = match algorithm.to_lowercase().as_str() {
        "md5" => {
            let child = Command::new("md5")
                .args(["-s", input])
                .output();
            match child {
                Ok(out) => {
                    let stdout = String::from_utf8_lossy(&out.stdout);
                    // 输出格式: MD5 ("input") = hash
                    stdout.rsplit("= ").next().unwrap_or("").trim().to_string()
                }
                Err(_) => return ToolResult::err("MD5 计算失败"),
            }
        }
        "sha1" | "sha-1" => run_shasum(input, "1"),
        "sha256" | "sha-256" => run_shasum(input, "256"),
        "sha512" | "sha-512" => run_shasum(input, "512"),
        _ => return ToolResult::err(format!("不支持的算法: {algorithm}")),
    };

    ToolResult::ok(result)
}

/// 使用 shasum 计算 Hash
fn run_shasum(input: &str, bits: &str) -> String {
    use std::process::{Command, Stdio};

    let mut child = Command::new("shasum")
        .args(["-a", bits])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();

    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(input.as_bytes());
    }

    let output = child.wait_with_output().unwrap();
    let stdout = String::from_utf8_lossy(&output.stdout);
    stdout.split_whitespace().next().unwrap_or("").to_string()
}

/// 翻译文本（使用免费 API）
///
/// @param text 源文本
/// @param from 源语言代码（auto 自动检测）
/// @param to 目标语言代码
pub async fn translate_text(text: &str, from: &str, to: &str) -> AppResult<String> {
    let has_cjk = text.chars().any(|c| matches!(c, '\u{4E00}'..='\u{9FFF}'));

    let actual_from = if from == "auto" {
        if has_cjk { "zh-CN" } else { "en" }
    } else if from == "zh" {
        "zh-CN"
    } else {
        from
    };

    let actual_to = if to == "auto" {
        if actual_from.starts_with("zh") { "en" } else { "zh-CN" }
    } else if to == "zh" {
        "zh-CN"
    } else {
        to
    };

    let url = format!(
        "https://api.mymemory.translated.net/get?q={}&langpair={}|{}",
        urlencoding::encode(text),
        actual_from,
        actual_to
    );

    let resp = reqwest::get(&url)
        .await
        .map_err(|e| format!("翻译请求失败: {e}"))?;

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("解析翻译结果失败: {e}"))?;

    Ok(json["responseData"]["translatedText"]
        .as_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "翻译结果为空".to_string())?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_format_json_valid() {
        let result = format_json(r#"{"name":"Fasty","version":1}"#, 2);
        assert!(result.success);
        assert!(result.data.contains("\"name\""));
        assert!(result.data.contains("\"Fasty\""));
    }

    #[test]
    fn test_format_json_invalid() {
        let result = format_json(r#"{"name": invalid}"#, 2);
        assert!(!result.success);
        assert!(result.error.unwrap().contains("JSON 解析错误"));
    }

    #[test]
    fn test_minify_json() {
        let result = minify_json(
            r#"{
            "a": 1,
            "b": 2
        }"#,
        );
        assert!(result.success);
        assert!(!result.data.contains('\n'));
        assert_eq!(result.data, r#"{"a":1,"b":2}"#);
    }

    #[test]
    fn test_timestamp_to_date_seconds() {
        let result = timestamp_to_date(1_700_000_000, "%Y-%m-%d %H:%M:%S");
        assert!(result.success);
        assert!(!result.data.is_empty());
    }

    #[test]
    fn test_timestamp_to_date_millis() {
        let result = timestamp_to_date(1_700_000_000_000, "%Y-%m-%d");
        assert!(result.success);
        assert!(result.data.contains("2023") || result.data.contains("2024"));
    }

    #[test]
    fn test_date_to_timestamp() {
        let result = date_to_timestamp("2024-01-01 00:00:00");
        assert!(result.success);
        let ts: i64 = result.data.parse().unwrap();
        assert!(ts > 0);
    }

    #[test]
    fn test_get_current_timestamp() {
        let result = get_current_timestamp();
        assert!(result.success);
        assert!(result.data.contains("seconds"));
        assert!(result.data.contains("milliseconds"));
    }

    #[test]
    fn test_calculator_basic() {
        assert_eq!(calculate("1 + 2").data, "3");
        assert_eq!(calculate("10 - 3").data, "7");
        assert_eq!(calculate("4 * 5").data, "20");
        assert_eq!(calculate("15 / 3").data, "5");
    }

    #[test]
    fn test_calculator_parentheses() {
        let result = calculate("(2 + 3) * 4");
        assert!(result.success);
        assert_eq!(result.data, "20");
    }

    #[test]
    fn test_calculator_power() {
        let result = calculate("2 ^ 3");
        assert!(result.success);
        assert_eq!(result.data, "8");
    }

    #[test]
    fn test_calculator_decimal() {
        let result = calculate("1.5 + 2.5");
        assert!(result.success);
        assert_eq!(result.data, "4");
    }

    #[test]
    fn test_calculator_divide_by_zero() {
        let result = calculate("1 / 0");
        assert!(!result.success);
        assert_eq!(result.error.unwrap(), "除零错误");
    }

    #[test]
    fn test_base64_encode_decode() {
        let encoded = base64_encode("Hello, Fasty!");
        assert!(encoded.success);
        assert_eq!(encoded.data, "SGVsbG8sIEZhc3R5IQ==");

        let decoded = base64_decode(&encoded.data);
        assert!(decoded.success);
        assert_eq!(decoded.data, "Hello, Fasty!");
    }

    #[test]
    fn test_base64_decode_invalid() {
        let result = base64_decode("not!!!valid");
        assert!(!result.success);
    }
}
