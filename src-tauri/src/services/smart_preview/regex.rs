// @author ixxxxoooo
//! 预编译正则表达式常量

use regex::Regex;
use std::sync::LazyLock;

/// URL 正则
pub(crate) static RE_URL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^(https?|ftp)://[^\s/$.?#].[^\s]*$").unwrap());

/// IPv4 正则
pub(crate) static RE_IPV4: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$").unwrap()
});

/// 邮箱正则
pub(crate) static RE_EMAIL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$").unwrap());

/// 十六进制颜色正则（#RGB / #RRGGBB / #RRGGBBAA）
pub(crate) static RE_HEX_COLOR: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$").unwrap());

/// rgb() 颜色正则
pub(crate) static RE_RGB_COLOR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(,\s*[\d.]+\s*)?\)$")
        .unwrap()
});

/// hsl() 颜色正则
pub(crate) static RE_HSL_COLOR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^hsla?\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*(,\s*[\d.]+\s*)?\)$",
    )
    .unwrap()
});

/// 手机号码正则（支持国内 11 位手机号，可选 +86 或空格分隔）
pub(crate) static RE_PHONE_CN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:\+?86\s*[- ]?)?(1[3-9]\d)\s*[- ]?(\d{4})\s*[- ]?(\d{4})$").unwrap()
});

/// URL 编码字符特征（包含形如 %20 或 %E4%BD%A0）
pub(crate) static RE_URL_ENCODED: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(%[0-9a-fA-F]{2}){1,}").unwrap()
});

/// 常见单位与货币提取正则
pub(crate) static RE_UNIT_CONVERT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?i)([$¥€£])?\s*(\d+(?:\.\d+)?)\s*(mb|gb|tb|kb|kg|g|lb|oz|km|m|cm|mm|°c|°f|c|f|usd|cny|eur|jpy|gbp)?$").unwrap()
});
