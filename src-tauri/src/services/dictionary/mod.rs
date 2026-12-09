// @author ixxxxoooo
//! 轻量极速内置英汉简明词典服务
//!
//! 架构设计（遵循业界极简词典最佳实践）：
//! - 本地 SQLite 离线驱动：基于 B-Tree 索引点查，常驻内存 0 MB，单次点查 < 0.1ms；
//! - 纯净简明释义：仅保留最核心的纯中文释义与音标，彻底剔除长篇例句、拼音注音与杂质；
//! - 多维搜索支持：支持英文精确/前缀/模糊容错与汉英反向加权打分检索；
//! - 兜底系统词典：未命中生僻词联动 macOS 系统官方权威词典，并进行严格的纯净化提取。

use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::sync::Once;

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

static DICT_INIT: Once = Once::new();

/// 确保本地词典已流式导入 SQLite 数据库（仅在首次使用或表为空时执行一次事务导入）
pub fn ensure_dictionary_loaded() {
    DICT_INIT.call_once(|| {
        #[cfg(test)]
        crate::storage::database::ensure_test_db();

        let count: i64 = match crate::storage::database::query_single(
            "SELECT COUNT(*) FROM dictionary",
            &[],
            |row| row.get(0),
        ) {
            Ok(Some(c)) => c,
            _ => 0,
        };

        if count > 0 {
            return;
        }

        log::info!("[dictionary] 首次使用，正在将内置核心词库导入 SQLite...");
        let compressed_bytes = include_bytes!("embedded_dict.txt.gz");
        let mut decoder = GzDecoder::new(&compressed_bytes[..]);
        let mut s = String::with_capacity(1024 * 1024 * 2);
        if let Err(e) = decoder.read_to_string(&mut s) {
            log::error!("[dictionary] 解压内置词典失败: {e}");
            return;
        }

        let res = crate::storage::database::with_transaction(|tx| {
            let mut stmt = tx.prepare(
                "INSERT OR IGNORE INTO dictionary (word, phonetic, definition) VALUES (?1, ?2, ?3)",
            )?;
            for line in s.lines() {
                let mut parts = line.split('\t');
                if let (Some(w), Some(ph), Some(tr)) = (parts.next(), parts.next(), parts.next()) {
                    let w_clean = w.trim().to_lowercase();
                    let ph_clean = ph.trim();
                    let def_clean = tr.trim();
                    if !w_clean.is_empty() && !def_clean.is_empty() {
                        let _ = stmt.execute(rusqlite::params![w_clean, ph_clean, def_clean]);
                    }
                }
            }
            Ok(())
        });

        if let Err(e) = res {
            log::error!("[dictionary] 写入本地词库失败: {e}");
        } else {
            log::info!("[dictionary] 本地离线词库初始化完成，已转为 SQLite 驱动，常驻内存 0 MB");
        }
    });
}

/// 从 SQLite 数据库中按单词精准查询
fn query_db_word(word: &str) -> Option<WordEntry> {
    ensure_dictionary_loaded();
    let res = crate::storage::database::query_single(
        "SELECT word, phonetic, definition FROM dictionary WHERE word = ?1 LIMIT 1",
        &[&word],
        |row| {
            let w: String = row.get(0)?;
            let ph: String = row.get(1)?;
            let def: String = row.get(2)?;
            let brief = def.lines().next().unwrap_or(&def).to_string();
            Ok(WordEntry {
                word: w,
                phonetic: ph.clone(),
                phonetic_en: String::new(),
                phonetic_us: ph,
                brief_cn: brief,
                definition: def,
                examples: Vec::new(),
            })
        },
    );
    match res {
        Ok(Some(entry)) => Some(entry),
        _ => None,
    }
}

pub mod macos;

/// 查询单个单词或词组（以极简本地离线词库为主，系统官方词典标准音标与生僻词兜底为辅）
pub fn lookup(query: &str) -> Option<WordEntry> {
    let clean = query
        .trim()
        .trim_matches(|c: char| !c.is_alphabetic() && !c.is_whitespace())
        .to_lowercase();
    if clean.is_empty() {
        return None;
    }

    let local_direct = query_db_word(&clean);
    let sys_direct = macos::sys::lookup_system_dictionary(query.trim()).or_else(|| {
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
        let local_stem = query_db_word(&cand);
        let sys_stem = macos::sys::lookup_system_dictionary(&cand);
        if let Some(merged) = merge_entries(query.trim(), sys_stem, local_stem) {
            return Some(merged);
        }
    }

    None
}

/// 融合系统词典与本地词库条目（优先选用系统标准音标，释义严格保持纯净简明的中文，无杂乱例句与拼音）
fn merge_entries(
    word: &str,
    sys_opt: Option<WordEntry>,
    local_opt: Option<WordEntry>,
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

            // 优先采用本地词库纯净短释义，绝不被系统长篇例句或拼音污染
            let brief_cn = if !local.brief_cn.is_empty() {
                local.brief_cn
            } else {
                sys.brief_cn
            };
            let definition = if !local.definition.is_empty() {
                local.definition
            } else {
                sys.definition
            };

            Some(WordEntry {
                word: word.to_string(),
                phonetic,
                phonetic_en,
                phonetic_us,
                brief_cn,
                definition,
                examples: Vec::new(),
            })
        }
        (Some(sys), None) => Some(WordEntry {
            word: word.to_string(),
            ..sys
        }),
        (None, Some(local)) => Some(WordEntry {
            word: word.to_string(),
            ..local
        }),
        (None, None) => None,
    }
}

/// 智能多维搜索：支持英文模糊搜索（前缀、子串、容错）以及中文反向查询（基于 SQLite 索引）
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

/// 中文反向查询（汉英互查），基于 SQLite 索引查询与轻量加权排序
fn search_chinese(query: &str, limit: usize) -> Vec<WordEntry> {
    ensure_dictionary_loaded();
    let q = query.trim();
    if q.is_empty() {
        return Vec::new();
    }

    let pattern = format!("%{}%", q);
    let rows = match crate::storage::database::query(
        "SELECT word, phonetic, definition FROM dictionary WHERE definition LIKE ?1 LIMIT 120",
        &[&pattern],
        |row| {
            let w: String = row.get(0)?;
            let ph: String = row.get(1)?;
            let def: String = row.get(2)?;
            let brief = def.lines().next().unwrap_or(&def).to_string();
            Ok(WordEntry {
                word: w,
                phonetic: ph.clone(),
                phonetic_en: String::new(),
                phonetic_us: ph,
                brief_cn: brief,
                definition: def,
                examples: Vec::new(),
            })
        },
    ) {
        Ok(list) => list,
        Err(_) => Vec::new(),
    };

    let pos_markers = [
        "n. ", "v. ", "vt. ", "vi. ", "a. ", "adj. ", "adv. ", "prep. ", "conj. ", "pron. ",
    ];
    let mut scored: Vec<(i32, WordEntry)> = Vec::new();

    for entry in rows {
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
                    def[after_idx..]
                        .chars()
                        .next()
                        .map_or(true, is_cjk_separator)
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

    scored.sort_by(|a, b| {
        b.0.cmp(&a.0)
            .then_with(|| a.1.word.len().cmp(&b.1.word.len()))
    });
    scored.into_iter().take(limit).map(|(_, e)| e).collect()
}

/// 英文模糊搜索（系统权威词典精准直连 + SQLite 索引前缀匹配 + 轻量编辑距离容错）
fn search_english(query: &str, limit: usize) -> Vec<WordEntry> {
    ensure_dictionary_loaded();
    let q = query.trim();
    if q.is_empty() {
        return Vec::new();
    }

    let mut list = Vec::new();

    // 1. 精准查询探测（支持生僻词与高级短语联动）
    let sys_exact = lookup(q);
    if let Some(ref entry) = sys_exact {
        list.push(entry.clone());
    }

    let q_lower = q.to_lowercase();

    // 2. SQLite 前缀索引快速扫描
    let prefix_pattern = format!("{}%", q_lower);
    let prefix_rows = match crate::storage::database::query(
        "SELECT word, phonetic, definition FROM dictionary WHERE word LIKE ?1 AND word != ?2 LIMIT ?3",
        &[&prefix_pattern, &q_lower, &(limit as i64 * 2)],
        |row| {
            let w: String = row.get(0)?;
            let ph: String = row.get(1)?;
            let def: String = row.get(2)?;
            let brief = def.lines().next().unwrap_or(&def).to_string();
            Ok(WordEntry {
                word: w,
                phonetic: ph.clone(),
                phonetic_en: String::new(),
                phonetic_us: ph,
                brief_cn: brief,
                definition: def,
                examples: Vec::new(),
            })
        },
    ) {
        Ok(res) => res,
        Err(_) => Vec::new(),
    };

    for item in prefix_rows {
        if list
            .iter()
            .any(|existing: &WordEntry| existing.word.eq_ignore_ascii_case(&item.word))
        {
            continue;
        }
        list.push(item);
        if list.len() >= limit {
            return list;
        }
    }

    // 3. 若前缀匹配数量仍不足，进行轻量子串扫描
    if list.len() < limit && q_lower.len() >= 3 {
        let sub_pattern = format!("%{}%", q_lower);
        let sub_rows = match crate::storage::database::query(
            "SELECT word, phonetic, definition FROM dictionary WHERE word LIKE ?1 AND word NOT LIKE ?2 LIMIT 20",
            &[&sub_pattern, &prefix_pattern],
            |row| {
                let w: String = row.get(0)?;
                let ph: String = row.get(1)?;
                let def: String = row.get(2)?;
                let brief = def.lines().next().unwrap_or(&def).to_string();
                Ok(WordEntry {
                    word: w,
                    phonetic: ph.clone(),
                    phonetic_en: String::new(),
                    phonetic_us: ph,
                    brief_cn: brief,
                    definition: def,
                    examples: Vec::new(),
                })
            },
        ) {
            Ok(res) => res,
            Err(_) => Vec::new(),
        };

        for item in sub_rows {
            if list
                .iter()
                .any(|existing: &WordEntry| existing.word.eq_ignore_ascii_case(&item.word))
            {
                continue;
            }
            list.push(item);
            if list.len() >= limit {
                return list;
            }
        }
    }

    // 4. 编辑距离 <= 1 容错（如 appple -> apple）
    if list.is_empty() && q_lower.len() >= 3 {
        let cand_prefix = format!("{}%", &q_lower[..2.min(q_lower.len())]);
        if let Ok(cands) = crate::storage::database::query(
            "SELECT word, phonetic, definition FROM dictionary WHERE word LIKE ?1 LIMIT 100",
            &[&cand_prefix],
            |row| {
                let w: String = row.get(0)?;
                let ph: String = row.get(1)?;
                let def: String = row.get(2)?;
                let brief = def.lines().next().unwrap_or(&def).to_string();
                Ok(WordEntry {
                    word: w,
                    phonetic: ph.clone(),
                    phonetic_en: String::new(),
                    phonetic_us: ph,
                    brief_cn: brief,
                    definition: def,
                    examples: Vec::new(),
                })
            },
        ) {
            let mut scored = Vec::new();
            for entry in cands {
                let w = entry.word.to_lowercase();
                if (w.len() as isize - q_lower.len() as isize).abs() <= 1
                    && levenshtein_dist_le1(&w, &q_lower)
                {
                    scored.push(entry);
                }
            }
            for entry in scored.into_iter().take(limit) {
                list.push(entry);
            }
        }
    }

    list.truncate(limit);
    list
}

/// 是否为中文释义中的词素分隔符
fn is_cjk_separator(c: char) -> bool {
    matches!(
        c,
        ',' | '，'
            | ';'
            | '；'
            | ' '
            | '、'
            | '。'
            | '\r'
            | '\n'
            | '['
            | ']'
            | '('
            | ')'
            | '（'
            | '）'
    )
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

    let (short, long) = if l1 < l2 {
        (&chars1, &chars2)
    } else {
        (&chars2, &chars1)
    };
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
        assert_eq!(
            results[0].word.to_lowercase(),
            "apple",
            "搜'苹果'时'apple'应排在第一位"
        );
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
        assert!(
            entry.brief_cn.contains("苹果"),
            "brief_cn 应包含纯净中文'苹果'"
        );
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
