// @author ygw
//! 内存搜索引擎，支持插件动态注册、模糊匹配与中文关键词

use crate::models::{ContentMatcher, PluginManifest, SearchItem};
use fuzzy_matcher::skim::SkimMatcherV2;
use fuzzy_matcher::FuzzyMatcher;
use regex::Regex;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

/// 搜索引擎实例
pub struct SearchEngine {
    items: Vec<SearchItem>,
    /// 插件内容匹配规则（plugin_id -> matcher）
    content_matchers: HashMap<String, ContentMatcher>,
    /// 缓存的模糊匹配器（避免每次搜索重新创建）
    fuzzy_matcher: SkimMatcherV2,
}

static SEARCH_ENGINE: OnceLock<Mutex<SearchEngine>> = OnceLock::new();

impl SearchEngine {
    /// 创建空的搜索引擎
    pub fn new() -> Self {
        Self {
            items: Vec::new(),
            content_matchers: HashMap::new(),
            fuzzy_matcher: SkimMatcherV2::default(),
        }
    }

    /// 注册插件到搜索索引
    ///
    /// # 参数
    /// - `manifest`: 插件清单
    pub fn register_plugin(&mut self, manifest: &PluginManifest) {
        // 先移除旧条目，避免重复注册
        self.unregister_plugin(&manifest.id);

        if let Some(ref matcher) = manifest.content_match {
            self.content_matchers
                .insert(manifest.id.clone(), matcher.clone());
        }

        for cmd in &manifest.commands {
            let item_id = if manifest.commands.len() == 1 {
                manifest.id.clone()
            } else {
                format!("{}:{}", manifest.id, cmd.name)
            };

            self.items.push(SearchItem {
                id: item_id,
                title: cmd.title.clone(),
                subtitle: cmd.subtitle.clone(),
                icon: manifest.icon.clone(),
                item_type: "plugin".to_string(),
                keywords: cmd.keywords.clone(),
                score: 0,
                plugin_id: Some(manifest.id.clone()),
            });
        }
    }

    /// 从搜索索引移除指定插件
    ///
    /// # 参数
    /// - `plugin_id`: 插件 ID
    pub fn unregister_plugin(&mut self, plugin_id: &str) {
        self.items
            .retain(|item| item.plugin_id.as_deref() != Some(plugin_id));
        self.content_matchers.remove(plugin_id);
    }

    /// 注册设置项到搜索索引
    pub fn register_settings(&mut self) {
        self.items.retain(|item| item.item_type != "setting");

        self.items.push(SearchItem {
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
            plugin_id: None,
        });
    }

    /// 根据文本内容匹配插件
    ///
    /// # 参数
    /// - `text`: 待匹配文本
    ///
    /// # 返回值
    /// 第一个匹配的 plugin_id
    pub fn match_content(&self, text: &str) -> Option<String> {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return None;
        }

        for (plugin_id, matcher) in &self.content_matchers {
            if Self::matches_content(trimmed, matcher) {
                return Some(plugin_id.clone());
            }
        }

        None
    }

    /// 判断文本是否匹配规则
    fn matches_content(text: &str, matcher: &ContentMatcher) -> bool {
        if matcher.match_type != "regex" {
            return false;
        }

        match Regex::new(&matcher.pattern) {
            Ok(re) => re.is_match(text),
            Err(_) => false,
        }
    }

    /// 执行搜索，按匹配分数降序排列
    ///
    /// # 参数
    /// - `query`: 搜索关键词
    ///
    /// # 返回值
    /// 匹配结果列表（最多 10 条）
    pub fn search(&self, query: &str) -> Vec<SearchItem> {
        let query = query.trim();

        // 空查询返回所有项（最多 10 条）
        if query.is_empty() {
            return self.items.iter().take(10).cloned().collect();
        }

        let query_lower = query.to_lowercase();
        let mut results: Vec<SearchItem> = self
            .items
            .iter()
            .filter_map(|item| {
                let mut best_score: i64 = 0;

                // 匹配标题
                if let Some(score) = self.fuzzy_matcher.fuzzy_match(&item.title, query) {
                    best_score = best_score.max(score);
                }
                if let Some(score) = self.fuzzy_matcher.fuzzy_match(&item.title, &query_lower) {
                    best_score = best_score.max(score);
                }

                // 匹配副标题（支持中文）
                if let Some(score) = self.fuzzy_matcher.fuzzy_match(&item.subtitle, query) {
                    best_score = best_score.max(score);
                }

                // 匹配关键词
                for keyword in &item.keywords {
                    if keyword.contains(query) || query.contains(keyword.as_str()) {
                        best_score = best_score.max(100);
                    }
                    if let Some(score) = self.fuzzy_matcher.fuzzy_match(keyword, query) {
                        best_score = best_score.max(score);
                    }
                    if let Some(score) = self.fuzzy_matcher.fuzzy_match(keyword, &query_lower) {
                        best_score = best_score.max(score);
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
    SEARCH_ENGINE.get_or_init(|| Mutex::new(SearchEngine::new()))
}

/// 注册设置项（便捷方法）
pub fn register_settings_item() {
    let engine = get_search_engine();
    let mut engine = engine.lock().expect("搜索引擎锁被污染");
    engine.register_settings();
}

/// 执行搜索
pub fn search(query: &str) -> Vec<SearchItem> {
    let engine = get_search_engine();
    let engine = engine.lock().expect("搜索引擎锁被污染");
    engine.search(query)
}

/// 根据内容匹配插件（保留为公共 API，当前由 plugin_manager 代替）
#[allow(dead_code)]
pub fn match_content(text: &str) -> Option<String> {
    let engine = get_search_engine();
    let engine = engine.lock().expect("搜索引擎锁被污染");
    engine.match_content(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{ContentMatcher, PluginCommand};
    use crate::services::plugin_manager::PluginManager;

    /// 创建已注册全部内置插件的测试引擎
    fn create_engine_with_plugins() -> SearchEngine {
        let mut engine = SearchEngine::new();
        for manifest in PluginManager::scan_builtin_plugins() {
            engine.register_plugin(&manifest);
        }
        engine.register_settings();
        engine
    }

    #[test]
    fn test_empty_query_returns_all_items() {
        let engine = create_engine_with_plugins();
        let results = engine.search("");
        assert_eq!(results.len(), 5);
    }

    #[test]
    fn test_exact_match() {
        let engine = create_engine_with_plugins();
        let results = engine.search("Calc Pad");
        assert!(!results.is_empty());
        assert_eq!(results[0].id, "calc-pad");
    }

    #[test]
    fn test_fuzzy_match() {
        let engine = create_engine_with_plugins();
        let results = engine.search("calc");
        assert!(!results.is_empty());
        assert!(results.iter().any(|r| r.id == "calc-pad"));
    }

    #[test]
    fn test_chinese_search() {
        let engine = create_engine_with_plugins();
        let results = engine.search("剪贴板");
        assert!(!results.is_empty());
        assert_eq!(results[0].id, "clipboard-history");
    }

    #[test]
    fn test_register_unregister_plugin() {
        let mut engine = SearchEngine::new();
        let manifest = PluginManifest {
            id: "test-plugin".into(),
            name: "Test".into(),
            version: "1.0.0".into(),
            author: "ygw".into(),
            description: "测试插件".into(),
            icon: "test".into(),
            builtin: false,
            commands: vec![PluginCommand {
                name: "run".into(),
                title: "Test Plugin".into(),
                subtitle: "测试".into(),
                keywords: vec!["test".into()],
                shortcut: String::new(),
            }],
            permissions: vec![],
            content_match: Some(ContentMatcher {
                match_type: "regex".into(),
                pattern: r"^test$".into(),
            }),
        };

        engine.register_plugin(&manifest);
        assert_eq!(engine.search("test").len(), 1);
        assert_eq!(engine.match_content("test"), Some("test-plugin".to_string()));

        engine.unregister_plugin("test-plugin");
        assert!(engine.search("test").is_empty());
        assert!(engine.match_content("test").is_none());
    }

    #[test]
    fn test_plugin_item_type() {
        let engine = create_engine_with_plugins();
        let results = engine.search("json");
        assert!(!results.is_empty());
        assert_eq!(results[0].item_type, "plugin");
        assert_eq!(results[0].plugin_id.as_deref(), Some("json-formatter"));
    }

    #[test]
    fn test_settings_item_type() {
        let engine = create_engine_with_plugins();
        let results = engine.search("设置");
        assert!(!results.is_empty());
        assert_eq!(results[0].item_type, "setting");
        assert!(results[0].plugin_id.is_none());
    }
}
