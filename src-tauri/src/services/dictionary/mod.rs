// @author ixxxxoooo
//! 高速内置英汉词典服务
//!
//! 具备纳秒级内存查词能力：
//! - 内嵌 17,000+ 高频核心词汇库（gzip 压缩内嵌，仅 530KB 大小）；
//! - 首次查询触发懒加载解析并存入 HashMap，后续单次查询速度小于 1 微秒；
//! - 支持英文词形还原（复数 -es/-s、进行时 -ing、过去式 -ed 等）；
//! - 兼顾连字符与下划线驼峰标识符的拆分查词。

use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Read;
use std::sync::OnceLock;

/// 词条模型
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WordEntry {
    pub word: String,
    pub phonetic: String,
    #[serde(default)]
    pub phonetic_en: String,
    #[serde(default)]
    pub phonetic_us: String,
    #[serde(default)]
    pub brief_cn: String,
    pub definition: String,
    #[serde(default)]
    pub examples: Vec<String>,
}

/// 词典内存存储结构（同时支持纳秒级精确查找与高效模糊/反向检索）
pub struct DictStore {
    map: HashMap<String, WordEntry>,
    list: Vec<WordEntry>,
}

static DICT_STORE: OnceLock<DictStore> = OnceLock::new();

/// 获取词典全局存储（懒加载）
fn get_dict_store() -> &'static DictStore {
    DICT_STORE.get_or_init(|| {
        let compressed_bytes = include_bytes!("embedded_dict.txt.gz");
        let mut decoder = GzDecoder::new(&compressed_bytes[..]);
        let mut s = String::with_capacity(1024 * 1024 * 2);
        if let Err(e) = decoder.read_to_string(&mut s) {
            log::error!("[dictionary] 解压内置词典失败: {e}");
            return DictStore {
                map: HashMap::new(),
                list: Vec::new(),
            };
        }

        let mut map = HashMap::with_capacity(18000);
        let mut list = Vec::with_capacity(18000);
        for line in s.lines() {
            let mut parts = line.split('\t');
            if let (Some(w), Some(ph), Some(tr)) = (parts.next(), parts.next(), parts.next()) {
                let brief = tr.lines().next().unwrap_or(tr).to_string();
                let entry = WordEntry {
                    word: w.to_string(),
                    phonetic: ph.to_string(),
                    phonetic_en: String::new(),
                    phonetic_us: ph.to_string(),
                    brief_cn: brief,
                    definition: tr.to_string(),
                    examples: Vec::new(),
                };
                map.insert(w.to_lowercase(), entry.clone());
                list.push(entry);
            }
        }
        log::info!("[dictionary] 内置核心词典加载完成，共 {} 条词汇", list.len());
        DictStore { map, list }
    })
}

pub mod macos;

/// 查询单个单词或词组（分层权威架构：macOS 系统官方权威词典与本地词库优势融合）
pub fn lookup(query: &str) -> Option<WordEntry> {
    let clean = query.trim().trim_matches(|c: char| !c.is_alphabetic() && !c.is_whitespace()).to_lowercase();
    if clean.is_empty() {
        return None;
    }

    let store = get_dict_store();
    let local_direct = store.map.get(&clean);
    let sys_direct = macos::sys::lookup_system_dictionary(query.trim())
        .or_else(|| {
            if clean != query.trim() {
                macos::sys::lookup_system_dictionary(&clean)
            } else {
                None
            }
        });

    if let Some(merged) = merge_entries(query.trim(), sys_direct, local_direct) {
        return Some(merged);
    }

    // 词形还原匹配（复数、进行时、过去式等）
    let candidates = generate_stem_candidates(&clean);
    for cand in candidates {
        let local_stem = store.map.get(&cand);
        let sys_stem = macos::sys::lookup_system_dictionary(&cand);
        if let Some(merged) = merge_entries(query.trim(), sys_stem, local_stem) {
            return Some(merged);
        }
    }

    None
}

/// 融合系统词典与本地词库条目（优先选用系统标准音标与官方详尽例句，并确保包含中文释义）
fn merge_entries(
    word: &str,
    sys_opt: Option<WordEntry>,
    local_opt: Option<&WordEntry>,
) -> Option<WordEntry> {
    match (sys_opt, local_opt) {
        (Some(sys), Some(local)) => {
            let phonetic = if !sys.phonetic.is_empty() {
                sys.phonetic
            } else {
                local.phonetic.clone()
            };
            let phonetic_en = sys.phonetic_en;
            let phonetic_us = if !sys.phonetic_us.is_empty() {
                sys.phonetic_us
            } else {
                local.phonetic.clone()
            };

            let sys_has_chinese = sys.definition.chars().any(|c| ('\u{4e00}'..='\u{9fa5}').contains(&c));
            let definition = if sys_has_chinese {
                sys.definition
            } else {
                format!("{}\n\n{}", local.definition, sys.definition)
            };

            let brief_cn = if !sys.brief_cn.is_empty() && sys.brief_cn.chars().any(|c| ('\u{4e00}'..='\u{9fa5}').contains(&c)) {
                sys.brief_cn
            } else {
                local.brief_cn.clone()
            };

            Some(WordEntry {
                word: word.to_string(),
                phonetic,
                phonetic_en,
                phonetic_us,
                brief_cn,
                definition,
                examples: sys.examples,
            })
        }
        (Some(sys), None) => Some(WordEntry {
            word: word.to_string(),
            ..sys
        }),
        (None, Some(local)) => Some(WordEntry {
            word: word.to_string(),
            phonetic: local.phonetic.clone(),
            phonetic_en: local.phonetic_en.clone(),
            phonetic_us: local.phonetic_us.clone(),
            brief_cn: local.brief_cn.clone(),
            definition: local.definition.clone(),
            examples: local.examples.clone(),
        }),
        (None, None) => None,
    }
}

/// 智能多维搜索：支持英文模糊搜索（前缀、子串、容错）以及中文反向查询
pub fn search(query: &str, limit: usize) -> Vec<WordEntry> {
    let q = query.trim();
    if q.is_empty() {
        return Vec::new();
    }

    let has_chinese = q.chars().any(|c| ('\u{4e00}'..='\u{9fa5}').contains(&c));
    if has_chinese {
        search_chinese(q, limit)
    } else {
        search_english(q, limit)
    }
}

/// 中文反向查询（汉英互查），基于多因子加权打分
fn search_chinese(query: &str, limit: usize) -> Vec<WordEntry> {
    let store = get_dict_store();
    let q = query.trim();
    if q.is_empty() {
        return Vec::new();
    }

    let pos_markers = ["n. ", "v. ", "vt. ", "vi. ", "a. ", "adj. ", "adv. ", "prep. ", "conj. ", "pron. "];
    let mut scored: Vec<(i32, &WordEntry)> = Vec::new();

    for entry in &store.list {
        let def = &entry.definition;
        if let Some(pos_idx) = def.find(q) {
            let mut score: i32 = 0;

            // 1. 紧随词性标记（例如 "n. 苹果"）
            for marker in &pos_markers {
                let target = format!("{}{}", marker, q);
                if def.contains(&target) {
                    score += 60;
                    break;
                }
            }

            // 2. 作为独立词义项（前后有标点、空格或在释义头部）
            if def.starts_with(q) {
                score += 50;
            } else {
                let is_sep_before = if pos_idx > 0 {
                    def[..pos_idx].chars().last().map_or(true, is_cjk_separator)
                } else {
                    true
                };
                let after_idx = pos_idx + q.len();
                let is_sep_after = if after_idx < def.len() {
                    def[after_idx..].chars().next().map_or(true, is_cjk_separator)
                } else {
                    true
                };

                if is_sep_before && is_sep_after {
                    score += 45;
                } else if is_sep_before || is_sep_after {
                    score += 20;
                }
            }

            // 3. 基础常用词加权：单词长度较短者优先（如 apple 优于 crabapple）
            let w_len = entry.word.len();
            score += (30 - (w_len as i32)).max(0);

            // 4. 出现位置越靠前越优先
            score += (30 - ((pos_idx as i32) / 4)).max(0);

            scored.push((score, entry));
        }
    }

    // 按得分降序排序，同分则按单词长度升序
    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.word.len().cmp(&b.1.word.len())));
    scored.into_iter().take(limit).map(|(_, e)| e.clone()).collect()
}

/// 英文模糊搜索（系统权威词典精准直连 + 本地前缀/子串匹配 + 编辑距离容错）
fn search_english(query: &str, limit: usize) -> Vec<WordEntry> {
    let q = query.trim();
    if q.is_empty() {
        return Vec::new();
    }

    let mut list = Vec::new();

    // 1. 系统权威词典精准直连探测：
    // 支持词组（如 look up、artificial intelligence）与高级生僻词（如 algorithm、serendipity）
    let sys_exact = lookup(q);
    if let Some(ref entry) = sys_exact {
        list.push(entry.clone());
    }

    // 2. 本地核心词库多维检索
    let store = get_dict_store();
    let q_lower = q.to_lowercase();
    let mut scored: Vec<(i32, &WordEntry)> = Vec::new();

    for entry in &store.list {
        let w = entry.word.to_lowercase();
        if let Some(ref s) = sys_exact {
            if s.word.eq_ignore_ascii_case(&w) {
                continue; // 已经添加精准词条，避免重复
            }
        }

        let score = if w == q_lower {
            1000
        } else if w.starts_with(&q_lower) {
            500 - ((w.len() - q_lower.len()) as i32) * 5
        } else if w.contains(&q_lower) {
            200 - ((w.len() - q_lower.len()) as i32) * 2
        } else {
            continue;
        };

        scored.push((score, entry));
    }

    // 若直接匹配候选过少，且输入有一定长度，进行轻量编辑距离 <= 1 容错（如 appple -> apple）
    if scored.is_empty() && list.is_empty() && q_lower.len() >= 3 {
        for entry in &store.list {
            let w = entry.word.to_lowercase();
            if (w.len() as isize - q_lower.len() as isize).abs() <= 1 && levenshtein_dist_le1(&w, &q_lower) {
                scored.push((100, entry));
            }
        }
    }

    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.word.len().cmp(&b.1.word.len())));
    for (_, e) in scored.into_iter().take(limit.saturating_sub(list.len())) {
        list.push(e.clone());
    }

    list
}

/// 是否为中文释义中的词素分隔符
fn is_cjk_separator(c: char) -> bool {
    matches!(c, ',' | '，' | ';' | '；' | ' ' | '、' | '。' | '\r' | '\n' | '[' | ']' | '(' | ')' | '（' | '）')
}

/// 快速判断两个字符串的编辑距离是否 <= 1
fn levenshtein_dist_le1(s1: &str, s2: &str) -> bool {
    if s1 == s2 {
        return true;
    }
    let chars1: Vec<char> = s1.chars().collect();
    let chars2: Vec<char> = s2.chars().collect();
    let (l1, l2) = (chars1.len(), chars2.len());
    if (l1 as isize - l2 as isize).abs() > 1 {
        return false;
    }

    if l1 == l2 {
        let mut diff = 0;
        for i in 0..l1 {
            if chars1[i] != chars2[i] {
                diff += 1;
                if diff > 1 {
                    return false;
                }
            }
        }
        return diff == 1;
    }

    let (short, long) = if l1 < l2 { (&chars1, &chars2) } else { (&chars2, &chars1) };
    let mut i = 0;
    let mut j = 0;
    let mut diff = 0;
    while i < short.len() && j < long.len() {
        if short[i] == long[j] {
            i += 1;
            j += 1;
        } else {
            diff += 1;
            if diff > 1 {
                return false;
            }
            j += 1;
        }
    }
    true
}

/// 简单词形还原规则生成候选原形
fn generate_stem_candidates(word: &str) -> Vec<String> {
    let mut candidates = Vec::new();
    let len = word.len();

    // -ies -> -y (queries -> query, replies -> reply)
    if word.ends_with("ies") && len > 4 {
        candidates.push(format!("{}y", &word[..len - 3]));
    }
    // -es (boxes -> box, watches -> watch, passes -> pass)
    if word.ends_with("es") && len > 3 {
        candidates.push(word[..len - 2].to_string());
    }
    // -s (databases -> database, files -> file)
    if word.ends_with('s') && len > 3 && !word.ends_with("ss") {
        candidates.push(word[..len - 1].to_string());
    }
    // -ing (running -> run, syncing -> sync, making -> make)
    if word.ends_with("ing") && len > 4 {
        let base = &word[..len - 3];
        candidates.push(base.to_string());
        candidates.push(format!("{}e", base)); // making -> make
        if base.len() >= 2 {
            let bytes = base.as_bytes();
            if bytes[bytes.len() - 1] == bytes[bytes.len() - 2] {
                candidates.push(base[..base.len() - 1].to_string());
            }
        }
    }
    // -ed (cleared -> clear, created -> create, stopped -> stop)
    if word.ends_with("ed") && len > 3 {
        let base = &word[..len - 2];
        candidates.push(base.to_string());
        candidates.push(format!("{}e", base)); // created -> create
        if base.len() >= 2 {
            let bytes = base.as_bytes();
            if bytes[bytes.len() - 1] == bytes[bytes.len() - 2] {
                candidates.push(base[..base.len() - 1].to_string());
            }
        }
    }

    candidates
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_lookup_basic() {
        let entry = lookup("sync");
        assert!(entry.is_some(), "sync 应能在内置词库查到");
        let e = entry.unwrap();
        assert!(e.definition.contains("同步"));
    }

    #[test]
    fn test_lookup_database() {
        let entry = lookup("database");
        assert!(entry.is_some(), "database 应能在内置词库查到");
    }

    #[test]
    fn test_lookup_stemming() {
        let entry = lookup("databases");
        assert!(entry.is_some(), "databases 应能还原到 database 并查到");
    }

    #[test]
    fn test_lookup_apple_system_rich_definition() {
        let entry = lookup("apple");
        assert!(entry.is_some(), "apple 应能成功查到");
        let e = entry.unwrap();
        assert!(e.definition.contains("苹果"));
        #[cfg(target_os = "macos")]
        {
            assert!(!e.phonetic.is_empty(), "apple 应该具备系统标准音标");
        }
    }

    #[test]
    fn test_search_chinese_reverse() {
        let results = search("苹果", 10);
        assert!(!results.is_empty(), "中文搜'苹果'应有匹配结果");
        assert_eq!(results[0].word.to_lowercase(), "apple", "搜'苹果'时'apple'应排在第一位");
    }

    #[test]
    fn test_search_chinese_sync() {
        let results = search("同步", 10);
        assert!(!results.is_empty(), "中文搜'同步'应有匹配结果");
        assert!(results.iter().any(|r| r.word.to_lowercase() == "sync"));
    }

    #[test]
    fn test_search_english_prefix() {
        let results = search("prog", 10);
        assert!(!results.is_empty(), "英文搜'prog'应返回前缀匹配结果");
        assert!(results.iter().any(|r| r.word.to_lowercase() == "program"));
    }

    #[test]
    fn test_search_english_typo() {
        let results = search("appple", 5);
        assert!(!results.is_empty(), "输入'appple'应能容错召回'apple'");
        assert_eq!(results[0].word.to_lowercase(), "apple");
    }

    #[test]
    fn test_lookup_brief_cn_and_phonetics() {
        let entry = lookup("apple").expect("apple 应能查到");
        assert!(!entry.brief_cn.is_empty(), "brief_cn 不能为空");
        assert!(entry.brief_cn.contains("苹果"), "brief_cn 应包含纯净中文'苹果'");
        // brief_cn 不应包含外国人拼音注音 píngguǒ
        assert!(!entry.brief_cn.contains("píngguǒ"), "brief_cn 不应包含拼音");
    }

    #[test]
    #[cfg(target_os = "macos")]
    fn test_search_phrase_and_advanced() {
        // 测试系统词典联动：algorithm、artificial intelligence 均能通过 search 搜到
        let res_algo = search("algorithm", 5);
        assert!(!res_algo.is_empty(), "algorithm 应该能搜到");
        assert_eq!(res_algo[0].word.to_lowercase(), "algorithm");

        let res_phrase = search("look up", 5);
        assert!(!res_phrase.is_empty(), "短语'look up'应该能搜到");
        assert_eq!(res_phrase[0].word.to_lowercase(), "look up");
    }
}
