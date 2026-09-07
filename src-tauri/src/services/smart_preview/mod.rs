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

mod detectors;
mod regex;
mod types;

pub use types::SmartPreview;

use detectors::data::plain_text_summary;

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
    if let Some(p) = detectors::file_path::detect(text) {
        previews.push(p);
    }

    // 2. JWT Token（三段式结构）
    if let Some(p) = detectors::encoding::detect_jwt(text) {
        previews.push(p);
    }

    // 3. 时间戳
    if let Some(p) = detectors::time::detect(text) {
        previews.push(p);
    }

    // 4. URL
    if let Some(p) = detectors::network::detect_url(text) {
        previews.push(p);
    }

    // 5. URL 编码字符（如 %E4%BD%A0%E5%A5%BD）
    if let Some(p) = detectors::encoding::detect_url_encoded(text) {
        previews.push(p);
    }

    // 6. Base64 编码
    if let Some(p) = detectors::encoding::detect_base64(text) {
        previews.push(p);
    }

    // 7. 颜色
    if let Some(p) = detectors::color::detect(text) {
        previews.push(p);
    }

    // 8. IP 地址
    if let Some(p) = detectors::network::detect_ip(text) {
        previews.push(p);
    }

    // 9. JSON
    if let Some(p) = detectors::data::detect_json(text) {
        previews.push(p);
    }

    // 10. 数学表达式
    if let Some(p) = detectors::data::detect_math(text) {
        previews.push(p);
    }

    // 11. 单位与货币换算
    if let Some(p) = detectors::unit::detect(text) {
        previews.push(p);
    }

    // 12. 手机号码
    if let Some(p) = detectors::network::detect_phone(text) {
        previews.push(p);
    }

    // 13. 邮箱
    if let Some(p) = detectors::network::detect_email(text) {
        previews.push(p);
    }

    // 14. 代码片段
    if let Some(p) = detectors::language::detect_code_snippet(text) {
        previews.push(p);
    }

    // 15. 翻译候选（中文或英文）
    if let Some(p) = detectors::language::detect(text) {
        previews.push(p);
    }

    // 兜底：如果没有任何匹配，返回纯文本摘要
    if previews.is_empty() {
        previews.push(plain_text_summary(text));
    }

    previews
}
