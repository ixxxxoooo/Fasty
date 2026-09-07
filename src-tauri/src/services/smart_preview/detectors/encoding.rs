// @author ixxxxoooo
//! Base64 / URL 编码 / JWT 检测

use crate::services::smart_preview::regex::RE_URL_ENCODED;
use crate::services::smart_preview::types::SmartPreview;
use base64::prelude::*;
use chrono::Local;

/// 检测 Base64 编码
pub fn detect_base64(text: &str) -> Option<SmartPreview> {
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
        let printable_count = decoded_str
            .chars()
            .filter(|c| !c.is_control() || *c == '\n' || *c == '\t')
            .count();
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
pub fn detect_url_encoded(text: &str) -> Option<SmartPreview> {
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
pub fn detect_jwt(text: &str) -> Option<SmartPreview> {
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
    let expired = payload_val
        .get("exp")
        .and_then(|exp| exp.as_i64())
        .map(|exp| {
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::smart_preview::detect;

    #[test]
    fn test_detect_base64() {
        let previews = detect("SGVsbG8gV29ybGQ=");
        assert!(previews.iter().any(
            |p| matches!(p, SmartPreview::Base64 { decoded, .. } if decoded == "Hello World")
        ));
    }

    #[test]
    fn test_detect_url_encoded() {
        let previews = detect("%E4%BD%A0%E5%A5%BD%E4%B8%96%E7%95%8C");
        assert!(previews.iter().any(
            |p| matches!(p, SmartPreview::UrlEncoded { decoded, .. } if decoded == "你好世界")
        ));
    }

    #[test]
    fn test_detect_jwt() {
        let jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
        let previews = detect(jwt);
        assert!(previews
            .iter()
            .any(|p| matches!(p, SmartPreview::Jwt { .. })));
    }
}
