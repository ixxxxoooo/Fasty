// @author ixxxxoooo
//! URL / IP / 邮箱 / 手机号检测

use crate::services::smart_preview::regex::{RE_EMAIL, RE_IPV4, RE_PHONE_CN, RE_URL};
use crate::services::smart_preview::types::SmartPreview;

/// 检测 URL
pub fn detect_url(text: &str) -> Option<SmartPreview> {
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

/// 检测 IPv4 地址
pub fn detect_ip(text: &str) -> Option<SmartPreview> {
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

/// 检测邮箱
pub fn detect_email(text: &str) -> Option<SmartPreview> {
    if !RE_EMAIL.is_match(text) {
        return None;
    }

    let domain = text.split('@').nth(1).unwrap_or("").to_string();

    Some(SmartPreview::Email {
        email: text.to_string(),
        domain,
    })
}

/// 检测手机号码
pub fn detect_phone(text: &str) -> Option<SmartPreview> {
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::smart_preview::detect;

    #[test]
    fn test_detect_url() {
        let previews = detect("https://www.example.com/path?q=1");
        assert!(previews
            .iter()
            .any(|p| matches!(p, SmartPreview::Url { .. })));
    }

    #[test]
    fn test_detect_url_http() {
        let previews = detect("http://insecure.example.com");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::Url { protocol, .. } if protocol == "http")),
            "http 协议应被正确识别"
        );
    }

    #[test]
    fn test_detect_url_no_match_plain_domain() {
        // 无协议前缀的域名不识别为 URL
        let previews = detect("example.com");
        assert!(!previews
            .iter()
            .any(|p| matches!(p, SmartPreview::Url { .. })));
    }

    #[test]
    fn test_detect_email() {
        let previews = detect("hello@example.com");
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::Email { domain, .. } if domain == "example.com")
            ),
            "应识别为 Email 且域名正确"
        );
    }

    #[test]
    fn test_detect_email_not_plain() {
        // 非邮箱不应产生 Email 类型
        let previews = detect("not-an-email");
        assert!(!previews
            .iter()
            .any(|p| matches!(p, SmartPreview::Email { .. })));
    }

    #[test]
    fn test_detect_ipv4() {
        let previews = detect("192.168.1.1");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::IpAddress { version, .. } if version == "IPv4")),
            "应识别为 IPv4 地址"
        );
    }

    #[test]
    fn test_detect_ip_invalid_octet() {
        // 八位组超过 255 不应识别为 IP
        let previews = detect("999.1.1.1");
        assert!(!previews
            .iter()
            .any(|p| matches!(p, SmartPreview::IpAddress { .. })));
    }

    #[test]
    fn test_detect_phone() {
        let previews = detect("13800138000");
        assert!(previews.iter().any(
            |p| matches!(p, SmartPreview::PhoneNumber { formatted, .. } if formatted == "138 0013 8000")
        ));
    }

    #[test]
    fn test_detect_phone_with_country_code() {
        let previews = detect("+8613800138000");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::PhoneNumber { .. })),
            "+86 国际格式手机号应被识别"
        );
    }
}
