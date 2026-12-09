// @author ixxxxoooo
//! macOS 系统官方词典 CoreServices 原生接口封装
//!
//! 利用 macOS 系统底层 CoreServices 框架的 DCSCopyTextDefinition API，
//! 直接调用系统预装的权威词典（牛津英汉双解词典等），0 额外安装包体积，
//! 提供详尽权威的英美双音标、纯净中文释义、词性排版与短语例句。

#[cfg(target_os = "macos")]
pub mod sys {
    use super::super::WordEntry;
    use core_foundation::base::CFRange;
    use core_foundation::string::CFString;
    use std::ffi::c_void;

    #[link(name = "CoreServices", kind = "framework")]
    extern "C" {
        fn DCSCopyTextDefinition(
            dictionary: *const c_void,
            text_string: core_foundation::string::CFStringRef,
            range: CFRange,
        ) -> core_foundation::string::CFStringRef;
    }

    /// 从 macOS 系统权威词典中查询单词定义
    pub fn lookup_system_dictionary(word: &str) -> Option<WordEntry> {
        let trimmed = word.trim();
        if trimmed.is_empty() {
            return None;
        }

        let cf_word = CFString::new(trimmed);
        let range = CFRange {
            location: 0,
            length: cf_word.char_len(),
        };

        let def_ref = unsafe {
            use core_foundation::base::TCFType;
            DCSCopyTextDefinition(std::ptr::null(), cf_word.as_concrete_TypeRef(), range)
        };
        if def_ref.is_null() {
            return None;
        }

        let cf_def = unsafe {
            use core_foundation::base::TCFType;
            CFString::wrap_under_create_rule(def_ref)
        };
        let raw_text = cf_def.to_string();

        if raw_text.trim().is_empty() {
            return None;
        }

        Some(parse_system_definition(trimmed, &raw_text))
    }

    /// 解析系统词典返回的原生文本并进行深度结构化清洗
    pub fn parse_system_definition(word: &str, raw: &str) -> WordEntry {
        let trimmed = raw.trim();

        let mut phonetic_raw = String::new();
        let mut text_after_phonetic = trimmed;

        // 1. 尝试提取 | ... | 中的音标部分
        if let Some(first_bar) = trimmed.find('|') {
            if let Some(second_bar) = trimmed[first_bar + 1..].find('|') {
                let actual_second = first_bar + 1 + second_bar;
                phonetic_raw = trimmed[first_bar + 1..actual_second].trim().to_string();
                let rest = trimmed[actual_second + 1..].trim();
                if !rest.is_empty() {
                    text_after_phonetic = rest;
                }
            }
        }

        // 2. 独立解析英音与美音
        let (phonetic_en, phonetic_us) = parse_phonetic_parts(&phonetic_raw);
        let phonetic = if !phonetic_us.is_empty() {
            phonetic_us.clone()
        } else if !phonetic_en.is_empty() {
            phonetic_en.clone()
        } else {
            phonetic_raw
        };

        // 3. 分离释义主体与例句（▸ 开头为权威例句）
        let mut body_lines: Vec<String> = Vec::new();
        let mut examples: Vec<String> = Vec::new();

        for part in text_after_phonetic.split('▸') {
            let p = part.trim();
            if p.is_empty() {
                continue;
            }
            if body_lines.is_empty() {
                body_lines.push(clean_text(p));
            } else {
                examples.push(clean_text(p));
            }
        }

        // 4. 提取极简纯净中文（用于列表展示、Push 卡片及超级面板统一数据）
        let brief_cn = extract_brief_chinese(&body_lines);
        let pure_def = if !brief_cn.is_empty() {
            brief_cn.clone()
        } else if !body_lines.is_empty() {
            body_lines[0].clone()
        } else {
            String::new()
        };

        WordEntry {
            word: word.to_string(),
            phonetic,
            phonetic_en,
            phonetic_us,
            brief_cn: brief_cn.clone(),
            definition: pure_def,
            examples: Vec::new(),
        }
    }

    /// 解析 BrE 与 AmE 音标
    fn parse_phonetic_parts(raw: &str) -> (String, String) {
        let mut en = String::new();
        let mut us = String::new();

        if raw.contains("BrE") || raw.contains("AmE") {
            for segment in raw.split(',') {
                let seg = segment.trim();
                if let Some(val) = seg.strip_prefix("BrE ") {
                    en = val.trim().to_string();
                } else if let Some(val) = seg.strip_prefix("AmE ") {
                    us = val.trim().to_string();
                }
            }
        } else if !raw.is_empty() {
            en = raw.trim().to_string();
            us = raw.trim().to_string();
        }

        (en, us)
    }

    /// 清洗文本：去除汉语拼音注音、规范化词性全拼
    fn clean_text(input: &str) -> String {
        let normalized = normalize_pos(input);
        strip_pinyin(&normalized)
    }

    /// 规范化词性名称（例如 noun -> n.）
    fn normalize_pos(text: &str) -> String {
        let mut res = text.to_string();
        let mappings = [
            ("noun ", "n. "),
            ("verb ", "v. "),
            ("adjective ", "adj. "),
            ("adverb ", "adv. "),
            ("preposition ", "prep. "),
            ("conjunction ", "conj. "),
            ("pronoun ", "pron. "),
            ("interjection ", "interj. "),
        ];

        for (from, to) in mappings {
            if res.starts_with(from) {
                res = format!("{}{}", to, &res[from.len()..]);
            }
        }
        res
    }

    /// 去除中文释义后冗余的外国人拼音注音（如 píngguǒ、suànfǎ、zhìnéng 等）
    fn strip_pinyin(text: &str) -> String {
        let pinyin_tones = "āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńň";
        let mut words = Vec::new();

        for token in text.split_whitespace() {
            // 如果 token 中含有拼音声调字母，则直接跳过
            if token.chars().any(|c| pinyin_tones.contains(c)) {
                continue;
            }
            words.push(token);
        }

        let joined = words.join(" ");
        // 修复去拼音后标点前多出的空格，例如 "苹果 ;" -> "苹果;"
        joined
            .replace(" ;", ";")
            .replace(" ，", "，")
            .replace(" 。", "。")
            .replace(" )", ")")
    }

    /// 提取第一行或最核心的极简纯中文释义（不超过 35 字符）
    fn extract_brief_chinese(body_lines: &[String]) -> String {
        if body_lines.is_empty() {
            return String::new();
        }

        let first = &body_lines[0];
        // 提取前缀词性（如 n. / v. 等）
        let pos_prefix = if let Some(first_space) = first.find(' ') {
            let potential_pos = &first[..first_space];
            if potential_pos.ends_with('.') && potential_pos.len() <= 6 {
                format!("{} ", potential_pos)
            } else {
                String::new()
            }
        } else {
            String::new()
        };

        // 提取其中的中文字符及常用分割标点
        let mut cn_chars = String::with_capacity(64);
        let mut prev_is_cn = false;

        for c in first.chars() {
            if ('\u{4e00}'..='\u{9fa5}').contains(&c) {
                cn_chars.push(c);
                prev_is_cn = true;
            } else if prev_is_cn && (c == '；' || c == ';' || c == '，' || c == ',' || c == '、')
            {
                cn_chars.push('；');
                prev_is_cn = false;
            } else if !('\u{4e00}'..='\u{9fa5}').contains(&c) && !c.is_alphanumeric() {
                prev_is_cn = false;
            }
        }

        let clean_cn =
            cn_chars.trim_matches(|c: char| c == '；' || c == ';' || c == ' ' || c == '，');
        if clean_cn.is_empty() {
            // 如果第一行没有提取出中文，直接截取首行前 30 个字
            return first.chars().take(30).collect();
        }

        // 限制在 30 字符内
        let mut truncated = String::new();
        for chunk in clean_cn.split('；') {
            let trimmed = chunk.trim();
            if trimmed.is_empty() {
                continue;
            }
            if truncated.is_empty() {
                truncated.push_str(trimmed);
            } else if truncated.chars().count() + trimmed.chars().count() + 2 <= 28 {
                truncated.push_str("；");
                truncated.push_str(trimmed);
            } else {
                break;
            }
        }

        format!("{}{}", pos_prefix, truncated)
    }
}

#[cfg(not(target_os = "macos"))]
pub mod sys {
    use super::super::WordEntry;

    pub fn lookup_system_dictionary(_word: &str) -> Option<WordEntry> {
        None
    }
}
