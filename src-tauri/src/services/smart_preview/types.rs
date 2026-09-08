// @author ixxxxoooo
//! 智能预览结果类型定义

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
    /// 词典单词预览（针对英文单词/短词组的即时释义与音标）
    Dictionary {
        word: String,
        phonetic: String,
        definition: String,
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
