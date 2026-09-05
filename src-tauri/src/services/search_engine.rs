// @author ygw
//! 内存搜索引擎，支持插件动态注册、模糊匹配与中文关键词

use crate::models::{AppInfo, ContentMatcher, PluginManifest, SearchItem};
use fuzzy_matcher::skim::SkimMatcherV2;
use fuzzy_matcher::FuzzyMatcher;
use regex::Regex;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

/// 搜索引擎实例
pub struct SearchEngine {
    items: Vec<SearchItem>,
    /// 插件内容匹配规则（plugin_id -> matchers）
    content_matchers: HashMap<String, Vec<ContentMatcher>>,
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
        log::info!("注册插件到搜索索引: {}", manifest.id);
        // 先移除旧条目，避免重复注册
        self.unregister_plugin(&manifest.id);

        if let Some(ref matchers) = manifest.content_match {
            if !matchers.is_empty() {
                self.content_matchers
                    .insert(manifest.id.clone(), matchers.clone());
            }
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
        let before = self.items.len();
        self.items
            .retain(|item| item.plugin_id.as_deref() != Some(plugin_id));
        self.content_matchers.remove(plugin_id);
        let removed = before - self.items.len();
        if removed > 0 {
            log::info!("从搜索索引移除插件 {plugin_id}，共 {removed} 条");
        }
    }

    /// 注册应用列表到搜索索引
    ///
    /// # 参数
    /// - `apps`: macOS 应用信息列表
    pub fn register_apps(&mut self, apps: &[AppInfo]) {
        self.unregister_apps();

        for app in apps {
            let mut keywords = vec![app.name.to_lowercase()];
            if let Some(ref bid) = app.bundle_id {
                keywords.push(bid.to_lowercase());
            }

            self.items.push(SearchItem {
                id: format!("app:{}", app.path),
                title: app.name.clone(),
                subtitle: app.path.clone(),
                icon: "app".to_string(),
                item_type: "app".to_string(),
                keywords,
                score: 0,
                plugin_id: None,
            });
        }

        log::info!("注册 {} 个应用到搜索索引", apps.len());
    }

    /// 从搜索索引移除所有应用条目
    pub fn unregister_apps(&mut self) {
        let before = self.items.len();
        self.items.retain(|item| item.item_type != "app");
        let removed = before - self.items.len();
        if removed > 0 {
            log::info!("从搜索索引移除应用条目，共 {removed} 条");
        }
    }

    /// 注册设置项到搜索索引
    pub fn register_settings(&mut self) {
        self.items.retain(|item| item.item_type != "setting");
        log::info!("注册设置项到搜索索引");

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

        for (plugin_id, matchers) in &self.content_matchers {
            for matcher in matchers {
                if Self::matches_content(trimmed, matcher) {
                    return Some(plugin_id.clone());
                }
            }
        }

        None
    }

    /// 判断文本是否匹配规则（支持 regex/over/img/files 类型）
    fn matches_content(text: &str, matcher: &ContentMatcher) -> bool {
        match matcher.match_type.as_str() {
            "regex" => {
                if matcher.pattern.is_empty() {
                    return false;
                }
                if let Some(min) = matcher.min_length {
                    if text.len() < min {
                        return false;
                    }
                }
                if let Some(max) = matcher.max_length {
                    if text.len() > max {
                        return false;
                    }
                }
                match Regex::new(&matcher.pattern) {
                    Ok(re) => re.is_match(text),
                    Err(_) => false,
                }
            }
            "over" => {
                if let Some(min) = matcher.min_length {
                    if text.len() < min {
                        return false;
                    }
                }
                if let Some(max) = matcher.max_length {
                    if text.len() > max {
                        return false;
                    }
                }
                if let Some(ref exclude) = matcher.exclude {
                    if let Ok(re) = Regex::new(exclude) {
                        return !re.is_match(text);
                    }
                }
                true
            }
            "img" => {
                text.starts_with("data:image/")
                    || text.ends_with(".png")
                    || text.ends_with(".jpg")
                    || text.ends_with(".jpeg")
                    || text.ends_with(".gif")
                    || text.ends_with(".webp")
                    || text.ends_with(".svg")
            }
            "files" => {
                let path = std::path::Path::new(text);
                if !path.exists() {
                    return false;
                }
                if let Some(ref ft) = matcher.file_type {
                    match ft.as_str() {
                        "file" => {
                            if !path.is_file() {
                                return false;
                            }
                        }
                        "directory" => {
                            if !path.is_dir() {
                                return false;
                            }
                        }
                        _ => {}
                    }
                }
                if let Some(ref exts) = matcher.extensions {
                    if let Some(ext) = path.extension() {
                        let ext_str = ext.to_string_lossy().to_lowercase();
                        return exts.iter().any(|e| e.to_lowercase() == ext_str);
                    }
                    return false;
                }
                true
            }
            _ => false,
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
        let start = std::time::Instant::now();
        let query = query.trim();

        // 空查询返回所有项（最多 10 条）
        if query.is_empty() {
            let results: Vec<SearchItem> = self.items.iter().take(10).cloned().collect();
            log::debug!(
                "空查询搜索完成，返回 {} 条，耗时 {:?}",
                results.len(),
                start.elapsed()
            );
            return results;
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

        log::debug!(
            "搜索 query={query:?} 完成，返回 {} 条，耗时 {:?}",
            results.len(),
            start.elapsed()
        );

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
    use crate::models::{AppInfo, ContentMatcher, PluginCommand};
    use crate::services::plugin_manager::PluginManager;

    /// 创建已注册全部内置插件的测试引擎
    fn create_engine_with_plugins() -> SearchEngine {
        let mut engine = SearchEngine::new();
        let manifests = PluginManager::scan_all_plugins();
        let manifests = if manifests.is_empty() {
            PluginManager::scan_builtin_plugins_fallback()
        } else {
            manifests
        };
        for manifest in manifests {
            engine.register_plugin(&manifest);
        }
        engine.register_settings();
        engine
    }

    #[test]
    fn test_empty_query_returns_all_items() {
        let engine = create_engine_with_plugins();
        let results = engine.search("");
        assert!(results.len() >= 5);
    }

    #[test]
    fn test_exact_match() {
        let engine = create_engine_with_plugins();
        // 搜索中文名称或关键词
        let results = engine.search("计算");
        assert!(!results.is_empty());
        assert!(results.iter().any(|r| r.id == "calc-pad"));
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
        // 插件有多个 commands 时 ID 格式为 plugin_id:command_name
        assert!(results[0].id.starts_with("clipboard-history"));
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
            category: None,
            commands: vec![PluginCommand {
                name: "run".into(),
                title: "Test Plugin".into(),
                subtitle: "测试".into(),
                keywords: vec!["test".into()],
                shortcut: String::new(),
                main_hide: None,
            }],
            permissions: vec![],
            plugin_setting: None,
            content_match: Some(vec![ContentMatcher {
                match_type: "regex".into(),
                label: String::new(),
                pattern: r"^test$".into(),
                exclude: None,
                min_length: None,
                max_length: None,
                file_type: None,
                extensions: None,
            }]),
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

    #[test]
    fn test_register_apps() {
        let mut engine = SearchEngine::new();
        let apps = vec![
            AppInfo {
                name: "Safari".into(),
                path: "/Applications/Safari.app".into(),
                bundle_id: Some("com.apple.Safari".into()),
                icon_base64: None,
            },
            AppInfo {
                name: "Terminal".into(),
                path: "/Applications/Utilities/Terminal.app".into(),
                bundle_id: Some("com.apple.Terminal".into()),
                icon_base64: None,
            },
        ];

        engine.register_apps(&apps);
        assert_eq!(engine.search("safari").len(), 1);
        assert_eq!(engine.search("safari")[0].item_type, "app");
        assert!(engine.search("safari")[0].plugin_id.is_none());

        engine.unregister_apps();
        assert!(engine.search("safari").is_empty());
    }

    #[test]
    fn test_app_item_id_format() {
        let mut engine = SearchEngine::new();
        engine.register_apps(&[AppInfo {
            name: "Test".into(),
            path: "/Applications/Test.app".into(),
            bundle_id: None,
            icon_base64: None,
        }]);

        let results = engine.search("test");
        assert_eq!(results[0].id, "app:/Applications/Test.app");
    }
}
