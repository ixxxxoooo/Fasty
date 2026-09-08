// @author ygw
//! 硬编码内置插件 fallback（文件系统不可用时使用）

use super::PluginManager;
use crate::models::{CmdMatcher, Feature, FeatureCmd, MatchField, PluginManifest};

impl PluginManager {
    /// 硬编码内置插件 fallback（文件系统不可用时使用）
    ///
    /// # 返回值
    /// 硬编码的内置插件 manifest 列表（新版 features 格式）
    pub fn scan_builtin_plugins_fallback() -> Vec<PluginManifest> {
        vec![
            PluginManifest {
                id: "json-formatter".into(),
                name: "JSON 格式化".into(),
                main: "JsonFormatter.vue".into(),
                logo: Some("logo.png".into()),
                version: "1.0.0".into(),
                author: "ygw".into(),
                description: "格式化和压缩 JSON".into(),
                icon: "braces".into(),
                category: Some("development".into()),
                permissions: vec!["clipboard.read".into(), "clipboard.write".into()],
                plugin_setting: None,
                background: None,
                features: vec![Feature {
                    code: "format".into(),
                    explain: "JSON 格式化 / 美化 / 压缩".into(),
                    icon: "braces".into(),
                    main_hide: None,
                    cmds: vec![
                        FeatureCmd::Keyword("JSON 格式化".into()),
                        FeatureCmd::Keyword("json".into()),
                        FeatureCmd::Keyword("format".into()),
                        FeatureCmd::Keyword("格式化".into()),
                        FeatureCmd::Matcher(CmdMatcher {
                            match_type: "regex".into(),
                            label: "格式化 JSON".into(),
                            match_pattern: MatchField::Pattern(r#"^\s*[\{\[]"#.into()),
                            exclude: None,
                            min_length: None,
                            max_length: None,
                            file_type: None,
                            extensions: None,
                        }),
                    ],
                }],
            },
            PluginManifest {
                id: "timestamp-converter".into(),
                name: "时间戳转换".into(),
                main: "TimestampConverter.vue".into(),
                logo: Some("logo.png".into()),
                version: "1.0.0".into(),
                author: "ygw".into(),
                description: "时间戳与日期互转".into(),
                icon: "clock".into(),
                category: Some("development".into()),
                permissions: vec!["clipboard.read".into(), "clipboard.write".into()],
                plugin_setting: None,
                background: None,
                features: vec![Feature {
                    code: "convert".into(),
                    explain: "时间戳转换".into(),
                    icon: "clock".into(),
                    main_hide: None,
                    cmds: vec![
                        FeatureCmd::Keyword("时间戳转换".into()),
                        FeatureCmd::Keyword("timestamp".into()),
                        FeatureCmd::Keyword("时间戳".into()),
                        FeatureCmd::Keyword("time".into()),
                        FeatureCmd::Matcher(CmdMatcher {
                            match_type: "regex".into(),
                            label: "时间戳转换".into(),
                            match_pattern: MatchField::Pattern(r"^\d{10,13}$".into()),
                            exclude: None,
                            min_length: None,
                            max_length: None,
                            file_type: None,
                            extensions: None,
                        }),
                    ],
                }],
            },
            PluginManifest {
                id: "calc-pad".into(),
                name: "计算稿纸".into(),
                main: "Calculator.vue".into(),
                logo: Some("logo.png".into()),
                version: "1.0.0".into(),
                author: "ygw".into(),
                description: "数学计算稿纸".into(),
                icon: "calculator".into(),
                category: Some("utility".into()),
                permissions: vec![],
                plugin_setting: None,
                background: None,
                features: vec![Feature {
                    code: "calc".into(),
                    explain: "多行计算器".into(),
                    icon: "calculator".into(),
                    main_hide: None,
                    cmds: vec![
                        FeatureCmd::Keyword("计算稿纸".into()),
                        FeatureCmd::Keyword("calc".into()),
                        FeatureCmd::Keyword("计算".into()),
                        FeatureCmd::Keyword("calculator".into()),
                        FeatureCmd::Matcher(CmdMatcher {
                            match_type: "regex".into(),
                            label: "计算".into(),
                            match_pattern: MatchField::Pattern(r"^[\d(][\d+\-*/().%^\s,]+$".into()),
                            exclude: None,
                            min_length: Some(3),
                            max_length: Some(1000),
                            file_type: None,
                            extensions: None,
                        }),
                    ],
                }],
            },
            PluginManifest {
                id: "clipboard-history".into(),
                name: "剪贴板历史".into(),
                main: "ClipboardHistory.vue".into(),
                logo: Some("logo.png".into()),
                version: "1.0.0".into(),
                author: "ygw".into(),
                description: "剪贴板历史记录".into(),
                icon: "clipboard-list".into(),
                category: Some("utility".into()),
                permissions: vec!["clipboard.read".into()],
                plugin_setting: None,
                background: None,
                features: vec![Feature {
                    code: "history".into(),
                    explain: "查看和搜索剪贴板记录".into(),
                    icon: "clipboard-list".into(),
                    main_hide: None,
                    cmds: vec![
                        FeatureCmd::Keyword("剪贴板历史".into()),
                        FeatureCmd::Keyword("clipboard".into()),
                        FeatureCmd::Keyword("剪贴板".into()),
                        FeatureCmd::Keyword("粘贴板".into()),
                        FeatureCmd::Keyword("历史".into()),
                    ],
                }],
            },
            // 文件系统不可用时仍可搜到常用工具（避免「时钟」等关键词空结果）
            PluginManifest {
                id: "flip-clock".into(),
                name: "翻页时钟".into(),
                main: "FlipClock.vue".into(),
                logo: Some("logo.png".into()),
                version: "1.0.0".into(),
                author: "ixxxxoooo".into(),
                description: "复古机械翻页时钟与日期".into(),
                icon: "clock".into(),
                category: Some("utility".into()),
                permissions: vec![],
                plugin_setting: None,
                background: None,
                features: vec![Feature {
                    code: "clock".into(),
                    explain: "复古机械翻页时钟".into(),
                    icon: "clock".into(),
                    main_hide: None,
                    cmds: vec![
                        FeatureCmd::Keyword("翻页时钟".into()),
                        FeatureCmd::Keyword("时钟".into()),
                        FeatureCmd::Keyword("时间".into()),
                        FeatureCmd::Keyword("clock".into()),
                        FeatureCmd::Keyword("flip clock".into()),
                        FeatureCmd::Keyword("翻页钟".into()),
                        FeatureCmd::Keyword("桌面时钟".into()),
                    ],
                }],
            },
            PluginManifest {
                id: "lunar-calendar".into(),
                name: "日历".into(),
                main: "LunarCalendar.vue".into(),
                logo: Some("logo.png".into()),
                version: "1.0.0".into(),
                author: "ixxxxoooo".into(),
                description: "农历日历".into(),
                icon: "calendar".into(),
                category: Some("utility".into()),
                permissions: vec![],
                plugin_setting: None,
                background: None,
                features: vec![Feature {
                    code: "calendar".into(),
                    explain: "农历日历".into(),
                    icon: "calendar".into(),
                    main_hide: None,
                    cmds: vec![
                        FeatureCmd::Keyword("日历".into()),
                        FeatureCmd::Keyword("农历".into()),
                        FeatureCmd::Keyword("calendar".into()),
                    ],
                }],
            },
            PluginManifest {
                id: "word-counter".into(),
                name: "字数统计".into(),
                main: "index.html".into(),
                logo: Some("logo.png".into()),
                version: "1.0.0".into(),
                author: "ixxxxoooo".into(),
                description: "文本字数统计".into(),
                icon: "hash".into(),
                category: Some("utility".into()),
                permissions: vec!["clipboard.read".into()],
                plugin_setting: None,
                background: None,
                features: vec![Feature {
                    code: "count".into(),
                    explain: "统计字符数、单词数、行数".into(),
                    icon: "hash".into(),
                    main_hide: None,
                    cmds: vec![
                        FeatureCmd::Keyword("字数统计".into()),
                        FeatureCmd::Keyword("字数".into()),
                        FeatureCmd::Keyword("统计".into()),
                        FeatureCmd::Keyword("word".into()),
                        FeatureCmd::Keyword("count".into()),
                    ],
                }],
            },
            PluginManifest {
                id: "dns-switch".into(),
                name: "DNS 切换".into(),
                main: "DnsSwitch.vue".into(),
                logo: Some("logo.png".into()),
                version: "1.0.0".into(),
                author: "ixxxxoooo".into(),
                description: "快速切换 DNS".into(),
                icon: "globe".into(),
                category: Some("network".into()),
                permissions: vec![],
                plugin_setting: None,
                background: None,
                features: vec![Feature {
                    code: "switch".into(),
                    explain: "切换 DNS".into(),
                    icon: "globe".into(),
                    main_hide: None,
                    cmds: vec![
                        FeatureCmd::Keyword("DNS 切换".into()),
                        FeatureCmd::Keyword("DNS".into()),
                        FeatureCmd::Keyword("dns".into()),
                    ],
                }],
            },
            PluginManifest {
                id: "dictionary".into(),
                name: "简明词典".into(),
                main: "Dictionary.vue".into(),
                logo: Some("logo.png".into()),
                version: "1.0.0".into(),
                author: "ixxxxoooo".into(),
                description: "离线英文简明词典，支持秒级极速查词、模糊匹配与中文反查".into(),
                icon: "book-open".into(),
                category: Some("utility".into()),
                permissions: vec!["clipboard.write".into(), "media.tts".into()],
                plugin_setting: None,
                background: None,
                features: vec![Feature {
                    code: "lookup".into(),
                    explain: "极速查询英文单词及发音".into(),
                    icon: "book-open".into(),
                    main_hide: None,
                    cmds: vec![
                        FeatureCmd::Keyword("简明词典".into()),
                        FeatureCmd::Keyword("词典".into()),
                        FeatureCmd::Keyword("查词".into()),
                        FeatureCmd::Keyword("单词".into()),
                        FeatureCmd::Keyword("dict".into()),
                        FeatureCmd::Keyword("word".into()),
                    ],
                }],
            },
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_scan_builtin_plugins_fallback() {
        let plugins = PluginManager::scan_builtin_plugins_fallback();
        assert!(plugins.len() >= 4);
        assert!(plugins.iter().any(|p| p.id == "json-formatter"));
        assert!(plugins.iter().any(|p| p.id == "calc-pad"));
        assert!(plugins.iter().any(|p| p.id == "flip-clock"));
        assert!(plugins.iter().any(|p| p.id == "word-counter"));
        assert!(plugins.iter().any(|p| p.id == "dictionary"));
    }
}
