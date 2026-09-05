// @author ygw
//! 内存搜索引擎，支持模糊匹配与中文关键词

use crate::models::SearchItem;
use fuzzy_matcher::skim::SkimMatcherV2;
use fuzzy_matcher::FuzzyMatcher;
use std::sync::{Mutex, OnceLock};

/// 搜索引擎实例
pub struct SearchEngine {
    items: Vec<SearchItem>,
}

static SEARCH_ENGINE: OnceLock<Mutex<SearchEngine>> = OnceLock::new();

impl SearchEngine {
    /// 创建空的搜索引擎
    pub fn new() -> Self {
        Self { items: Vec::new() }
    }

    /// 初始化内置工具索引
    pub fn init(&mut self) {
        self.items = vec![
            SearchItem {
                id: "json-formatter".to_string(),
                title: "JSON Formatter".to_string(),
                subtitle: "JSON 格式化".to_string(),
                icon: "braces".to_string(),
                item_type: "tool".to_string(),
                keywords: vec![
                    "json".to_string(),
                    "format".to_string(),
                    "格式化".to_string(),
                    "美化".to_string(),
                ],
                score: 0,
            },
            SearchItem {
                id: "timestamp-converter".to_string(),
                title: "Timestamp Converter".to_string(),
                subtitle: "时间戳转换".to_string(),
                icon: "clock".to_string(),
                item_type: "tool".to_string(),
                keywords: vec![
                    "timestamp".to_string(),
                    "时间戳".to_string(),
                    "time".to_string(),
                    "日期".to_string(),
                ],
                score: 0,
            },
            SearchItem {
                id: "calculator".to_string(),
                title: "Calculator".to_string(),
                subtitle: "计算器".to_string(),
                icon: "calculator".to_string(),
                item_type: "tool".to_string(),
                keywords: vec![
                    "calc".to_string(),
                    "计算".to_string(),
                    "math".to_string(),
                    "数学".to_string(),
                ],
                score: 0,
            },
            SearchItem {
                id: "clipboard-history".to_string(),
                title: "Clipboard History".to_string(),
                subtitle: "剪贴板历史".to_string(),
                icon: "clipboard".to_string(),
                item_type: "tool".to_string(),
                keywords: vec![
                    "clipboard".to_string(),
                    "剪贴板".to_string(),
                    "paste".to_string(),
                    "复制".to_string(),
                ],
                score: 0,
            },
            SearchItem {
                id: "settings".to_string(),
                title: "Settings".to_string(),
                subtitle: "设置".to_string(),
                icon: "settings".to_string(),
                item_type: "setting".to_string(),
                keywords: vec![
                    "settings".to_string(),
                    "设置".to_string(),
                    "preference".to_string(),
                    "配置".to_string(),
                ],
                score: 0,
            },
        ];
    }

    /// 执行搜索，按匹配分数降序排列
    pub fn search(&self, query: &str) -> Vec<SearchItem> {
        let query = query.trim();

        // 空查询返回所有项（最多 10 条）
        if query.is_empty() {
            return self.items.iter().take(10).cloned().collect();
        }

        let matcher = SkimMatcherV2::default();
        let query_lower = query.to_lowercase();
        let mut results: Vec<SearchItem> = self
            .items
            .iter()
            .filter_map(|item| {
                let mut best_score: i64 = 0;

                // 匹配标题
                if let Some(score) = matcher.fuzzy_match(&item.title, query) {
                    best_score = best_score.max(score as i64);
                }
                if let Some(score) = matcher.fuzzy_match(&item.title, &query_lower) {
                    best_score = best_score.max(score as i64);
                }

                // 匹配副标题（支持中文）
                if let Some(score) = matcher.fuzzy_match(&item.subtitle, query) {
                    best_score = best_score.max(score as i64);
                }

                // 匹配关键词
                for keyword in &item.keywords {
                    if keyword.contains(query) || query.contains(keyword.as_str()) {
                        best_score = best_score.max(100);
                    }
                    if let Some(score) = matcher.fuzzy_match(keyword, query) {
                        best_score = best_score.max(score as i64);
                    }
                    if let Some(score) = matcher.fuzzy_match(keyword, &query_lower) {
                        best_score = best_score.max(score as i64);
                    }
                }

                // 精确 ID 匹配
                if item.id.contains(query) || item.id.contains(&query_lower) {
                    best_score = best_score.max(200);
                }

                if best_score > 0 {
                    let mut result = item.clone();
                    result.score = best_score;
                    Some(result)
                } else {
                    None
                }
            })
            .collect();

        results.sort_by(|a, b| b.score.cmp(&a.score));
        results.truncate(10);
        results
    }
}

impl Default for SearchEngine {
    fn default() -> Self {
        Self::new()
    }
}

/// 获取全局搜索引擎实例
pub fn get_search_engine() -> &'static Mutex<SearchEngine> {
    SEARCH_ENGINE.get_or_init(|| {
        let mut engine = SearchEngine::new();
        engine.init();
        Mutex::new(engine)
    })
}

/// 执行搜索
pub fn search(query: &str) -> Vec<SearchItem> {
    let engine = get_search_engine();
    let engine = engine.lock().expect("搜索引擎锁被污染");
    engine.search(query)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn create_engine() -> SearchEngine {
        let mut engine = SearchEngine::new();
        engine.init();
        engine
    }

    #[test]
    fn test_empty_query_returns_all_items() {
        let engine = create_engine();
        let results = engine.search("");
        assert_eq!(results.len(), 5);
    }

    #[test]
    fn test_exact_match() {
        let engine = create_engine();
        let results = engine.search("Calculator");
        assert!(!results.is_empty());
        assert_eq!(results[0].id, "calculator");
    }

    #[test]
    fn test_fuzzy_match() {
        let engine = create_engine();
        let results = engine.search("calc");
        assert!(!results.is_empty());
        assert!(results.iter().any(|r| r.id == "calculator"));
    }

    #[test]
    fn test_chinese_search() {
        let engine = create_engine();
        let results = engine.search("剪贴板");
        assert!(!results.is_empty());
        assert_eq!(results[0].id, "clipboard-history");
    }
}
