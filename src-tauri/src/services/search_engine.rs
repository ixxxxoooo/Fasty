// @author ixxxxoooo
//! 内存搜索引擎，支持插件动态注册、模糊匹配与中文关键词
//!
//! 性能优化：
//! 1. RwLock 替代 Mutex — 搜索（读）不阻塞其他搜索
//! 2. 预计算 lowercase 字段 — 避免每次搜索重复 to_lowercase
//! 3. 减少 fuzzy 匹配次数 — 仅对 query_lower 匹配一次
//! 4. 缓存编译后的 Regex — 避免每次 content_match 重新编译
//! 5. 优先 contains 快速筛选 — 命中后跳过昂贵的 fuzzy

use crate::models::{AppInfo, CmdMatcher, FeatureCmd, PluginManifest, SearchItem};
use fuzzy_matcher::skim::SkimMatcherV2;
use fuzzy_matcher::FuzzyMatcher;
use pinyin::ToPinyin;
use regex::Regex;
use std::collections::HashMap;
use std::sync::{OnceLock, RwLock};

/// 预编译的内容匹配规则
struct CachedContentMatcher {
    /// 原始匹配器配置
    config: CmdMatcher,
    /// 预编译的 match_pattern 正则
    compiled_pattern: Option<Regex>,
    /// 预编译的 exclude 正则
    compiled_exclude: Option<Regex>,
}

/// 搜索引擎内部索引项（含预计算字段）
struct IndexedItem {
    /// 原始搜索项（用于返回给前端）
    item: SearchItem,
    /// 标题小写（预计算，避免搜索时反复 to_lowercase）
    title_lower: String,
    /// 副标题小写
    subtitle_lower: String,
    /// 关键词小写列表
    keywords_lower: Vec<String>,
    /// 标题+关键词的全拼（小写，无空格）
    pinyin_full: String,
    /// 拼音首字母串（小写）
    pinyin_initials: String,
}

/// 将中文转为全拼与首字母，ASCII 原样保留（小写）
fn to_pinyin_fields(texts: &[&str]) -> (String, String) {
    let mut full = String::new();
    let mut initials = String::new();
    for text in texts {
        for ch in text.chars() {
            if let Some(py) = ch.to_pinyin() {
                let plain = py.plain();
                full.push_str(plain);
                if let Some(c) = plain.chars().next() {
                    initials.push(c);
                }
            } else if ch.is_ascii_alphanumeric() {
                let lower = ch.to_ascii_lowercase();
                full.push(lower);
                initials.push(lower);
            }
        }
    }
    (full, initials)
}

/// 搜索引擎实例
pub struct SearchEngine {
    items: Vec<IndexedItem>,
    /// 插件内容匹配规则（plugin_id -> 预编译匹配器列表）
    content_matchers: HashMap<String, Vec<CachedContentMatcher>>,
    /// 缓存的模糊匹配器
    fuzzy_matcher: SkimMatcherV2,
}

static SEARCH_ENGINE: OnceLock<RwLock<SearchEngine>> = OnceLock::new();

impl SearchEngine {
    /// 创建空的搜索引擎
    pub fn new() -> Self {
        Self {
            items: Vec::new(),
            content_matchers: HashMap::new(),
            fuzzy_matcher: SkimMatcherV2::default(),
        }
    }

    /// 创建索引项，预计算 lowercase / 拼音字段
    fn make_indexed(item: SearchItem) -> IndexedItem {
        let title_lower = item.title.to_lowercase();
        let subtitle_lower = item.subtitle.to_lowercase();
        let keywords_lower: Vec<String> =
            item.keywords.iter().map(|k| k.to_lowercase()).collect();
        let mut pinyin_sources: Vec<&str> = vec![item.title.as_str()];
        for k in &item.keywords {
            pinyin_sources.push(k.as_str());
        }
        let (pinyin_full, pinyin_initials) = to_pinyin_fields(&pinyin_sources);
        IndexedItem {
            item,
            title_lower,
            subtitle_lower,
            keywords_lower,
            pinyin_full,
            pinyin_initials,
        }
    }

    /// 注册动态搜索项（如网页快开条目，不覆盖插件本体）
    ///
    /// # 参数
    /// - `item`: 搜索项
    pub fn register_dynamic_item(&mut self, item: SearchItem) {
        let id = item.id.clone();
        self.items.retain(|idx| idx.item.id != id);
        self.items.push(Self::make_indexed(item));
    }

    /// 移除指定插件的动态项（item_type = web-quick）
    ///
    /// # 参数
    /// - `plugin_id`: 插件 ID
    pub fn unregister_plugin_dynamic(&mut self, plugin_id: &str) {
        self.items.retain(|idx| {
            !(idx.item.plugin_id.as_deref() == Some(plugin_id)
                && idx.item.item_type == "web-quick")
        });
    }

    /// 预编译内容匹配器的正则表达式
    fn compile_matcher(matcher: CmdMatcher) -> CachedContentMatcher {
        let compiled_pattern = {
            let pattern = matcher.match_pattern.as_pattern();
            if !pattern.is_empty() {
                Regex::new(pattern).ok()
            } else {
                None
            }
        };
        let compiled_exclude = matcher
            .exclude
            .as_ref()
            .and_then(|e| Regex::new(e).ok());
        CachedContentMatcher {
            config: matcher,
            compiled_pattern,
            compiled_exclude,
        }
    }

    /// 注册插件到搜索索引（从 features 提取搜索项和匹配器）
    ///
    /// # 参数
    /// - `manifest`: 插件配置文件
    pub fn register_plugin(&mut self, manifest: &PluginManifest) {
        log::info!("注册插件到搜索索引: {}", manifest.id);
        self.unregister_plugin(&manifest.id);

        // 收集所有匹配器
        let mut all_matchers: Vec<CmdMatcher> = Vec::new();

        for feature in &manifest.features {
            // 从 cmds 提取关键词（字符串）和匹配器（对象）
            let mut keywords: Vec<String> = Vec::new();
            for cmd in &feature.cmds {
                match cmd {
                    FeatureCmd::Keyword(kw) => keywords.push(kw.clone()),
                    FeatureCmd::Matcher(m) => all_matchers.push(m.clone()),
                }
            }

            // 第一个关键词作为标题，所有关键词作为搜索词
            let title = keywords.first().cloned().unwrap_or_else(|| feature.code.clone());

            let item_id = if manifest.features.len() == 1 {
                manifest.id.clone()
            } else {
                format!("{}:{}", manifest.id, feature.code)
            };

            // 图标优先用 feature 级别，回退到 manifest 级别
            let icon = if !feature.icon.is_empty() {
                feature.icon.clone()
            } else {
                manifest.icon.clone()
            };

            self.items.push(Self::make_indexed(SearchItem {
                id: item_id,
                title,
                subtitle: feature.explain.clone(),
                icon,
                item_type: "plugin".to_string(),
                keywords,
                score: 0,
                plugin_id: Some(manifest.id.clone()),
            }));
        }

        // 注册预编译匹配器
        if !all_matchers.is_empty() {
            let cached: Vec<CachedContentMatcher> = all_matchers
                .into_iter()
                .map(Self::compile_matcher)
                .collect();
            self.content_matchers.insert(manifest.id.clone(), cached);
        }
    }

    /// 从搜索索引移除指定插件
    ///
    /// # 参数
    /// - `plugin_id`: 插件 ID
    pub fn unregister_plugin(&mut self, plugin_id: &str) {
        let before = self.items.len();
        self.items
            .retain(|idx| idx.item.plugin_id.as_deref() != Some(plugin_id));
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

            self.items.push(Self::make_indexed(SearchItem {
                id: format!("app:{}", app.path),
                title: app.name.clone(),
                subtitle: app.path.clone(),
                icon: "app".to_string(),
                item_type: "app".to_string(),
                keywords,
                score: 0,
                plugin_id: None,
            }));
        }

        log::info!("注册 {} 个应用到搜索索引", apps.len());
    }

    /// 从搜索索引移除所有应用条目
    pub fn unregister_apps(&mut self) {
        let before = self.items.len();
        self.items.retain(|idx| idx.item.item_type != "app");
        let removed = before - self.items.len();
        if removed > 0 {
            log::info!("从搜索索引移除应用条目，共 {removed} 条");
        }
    }

    /// 注册设置项到搜索索引
    pub fn register_settings(&mut self) {
        self.items.retain(|idx| idx.item.item_type != "setting");
        log::info!("注册设置项到搜索索引");

        self.items.push(Self::make_indexed(SearchItem {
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
        }));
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
                if Self::matches_content_cached(trimmed, matcher) {
                    return Some(plugin_id.clone());
                }
            }
        }

        None
    }

    /// 使用预编译正则判断文本是否匹配规则
    fn matches_content_cached(text: &str, matcher: &CachedContentMatcher) -> bool {
        let cfg = &matcher.config;
        match cfg.match_type.as_str() {
            "regex" => {
                if let Some(min) = cfg.min_length {
                    if text.len() < min {
                        return false;
                    }
                }
                if let Some(max) = cfg.max_length {
                    if text.len() > max {
                        return false;
                    }
                }
                match &matcher.compiled_pattern {
                    Some(re) => re.is_match(text),
                    None => false,
                }
            }
            "over" => {
                if let Some(min) = cfg.min_length {
                    if text.len() < min {
                        return false;
                    }
                }
                if let Some(max) = cfg.max_length {
                    if text.len() > max {
                        return false;
                    }
                }
                if let Some(ref re) = matcher.compiled_exclude {
                    return !re.is_match(text);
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
                // 先用路径格式初筛，避免直接访问磁盘
                if !text.starts_with('/') && !text.starts_with('~') {
                    return false;
                }
                let path = std::path::Path::new(text);
                if !path.exists() {
                    return false;
                }
                if let Some(ref ft) = cfg.file_type {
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
                if let Some(ref exts) = cfg.extensions {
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

        // 空查询返回空列表（由前端「最近使用」决定是否展示）
        if query.is_empty() {
            log::debug!("空查询搜索完成，返回 0 条，耗时 {:?}", start.elapsed());
            return Vec::new();
        }

        let query_lower = query.to_lowercase();
        let mut results: Vec<SearchItem> = self
            .items
            .iter()
            .filter_map(|idx| {
                let mut best_score: i64 = 0;

                // 1. 精确 ID 匹配（最高优先级）
                if idx.item.id.contains(query) || idx.item.id.contains(&query_lower) {
                    best_score = best_score.max(200);
                }

                // 2. 关键词 contains 快速匹配（比 fuzzy 快 10x+）
                for kw in &idx.keywords_lower {
                    if kw.contains(&query_lower) || query_lower.contains(kw.as_str()) {
                        best_score = best_score.max(100);
                    }
                }

                // 3. 标题 contains 快速匹配
                if idx.title_lower.contains(&query_lower) {
                    best_score = best_score.max(150);
                }

                // 3.5 拼音全拼 / 首字母（支持「js」→ JSON、「bd」等）
                if best_score < 140 {
                    if idx.pinyin_full.contains(&query_lower) {
                        best_score = best_score.max(130);
                    } else if idx.pinyin_initials.contains(&query_lower) {
                        best_score = best_score.max(120);
                    }
                }

                // 4. 仅当快速匹配未命中时才使用 fuzzy（昂贵操作）
                if best_score == 0 {
                    // 标题模糊匹配（仅 query_lower，避免重复）
                    if let Some(score) =
                        self.fuzzy_matcher.fuzzy_match(&idx.title_lower, &query_lower)
                    {
                        best_score = best_score.max(score);
                    }

                    // 拼音模糊
                    if best_score == 0 {
                        if let Some(score) = self
                            .fuzzy_matcher
                            .fuzzy_match(&idx.pinyin_full, &query_lower)
                        {
                            best_score = best_score.max(score);
                        }
                    }

                    // 副标题模糊匹配
                    if best_score == 0 {
                        if let Some(score) = self
                            .fuzzy_matcher
                            .fuzzy_match(&idx.subtitle_lower, &query_lower)
                        {
                            best_score = best_score.max(score);
                        }
                    }

                    // 关键词模糊匹配
                    if best_score == 0 {
                        for kw in &idx.keywords_lower {
                            if let Some(score) =
                                self.fuzzy_matcher.fuzzy_match(kw, &query_lower)
                            {
                                best_score = best_score.max(score);
                                if best_score > 50 {
                                    break; // 已有不错的匹配，跳过剩余关键词
                                }
                            }
                        }
                    }
                }

                if best_score > 0 {
                    let mut result = idx.item.clone();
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

/// 获取全局搜索引擎实例（RwLock，支持并发读）
pub fn get_search_engine() -> &'static RwLock<SearchEngine> {
    SEARCH_ENGINE.get_or_init(|| RwLock::new(SearchEngine::new()))
}

/// 注册设置项（便捷方法）
pub fn register_settings_item() {
    let engine = get_search_engine();
    let mut engine = engine.write().expect("搜索引擎锁被污染");
    engine.register_settings();
}

/// 执行搜索
pub fn search(query: &str) -> Vec<SearchItem> {
    let engine = get_search_engine();
    let engine = engine.read().expect("搜索引擎锁被污染");
    engine.search(query)
}

/// 根据内容匹配插件（保留为公共 API，当前由 plugin_manager 代替）
#[allow(dead_code)]
pub fn match_content(text: &str) -> Option<String> {
    let engine = get_search_engine();
    let engine = engine.read().expect("搜索引擎锁被污染");
    engine.match_content(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AppInfo, CmdMatcher, Feature, FeatureCmd, MatchField};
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
    fn test_empty_query_returns_nothing() {
        let engine = create_engine_with_plugins();
        let results = engine.search("");
        assert!(results.is_empty(), "空查询应返回空列表，由前端控制最近使用");
    }

    #[test]
    fn test_exact_match() {
        let engine = create_engine_with_plugins();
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
        assert!(results[0].id.starts_with("clipboard-history"));
    }

    /// 拼音首字母 / 全拼应能命中中文标题插件
    #[test]
    fn test_pinyin_search() {
        let engine = create_engine_with_plugins();
        // 「进程管理」首字母 jcg l / 全拼片段
        let by_initial = engine.search("jcg");
        assert!(
            by_initial.iter().any(|r| r.id.contains("process")),
            "拼音首字母应命中进程管理: {:?}",
            by_initial.iter().map(|r| &r.id).collect::<Vec<_>>()
        );
        let by_full = engine.search("jincheng");
        assert!(
            by_full.iter().any(|r| r.id.contains("process")),
            "拼音全拼应命中进程管理"
        );
    }

    #[test]
    fn test_register_unregister_plugin() {
        let mut engine = SearchEngine::new();
        let manifest = PluginManifest {
            id: "test-plugin".into(),
            name: "Test".into(),
            main: "index.html".into(),
            logo: None,
            version: "1.0.0".into(),
            author: "ixxxxoooo".into(),
            description: "测试插件".into(),
            icon: "test".into(),
            category: None,
            permissions: vec![],
            plugin_setting: None,
            background: None,
            features: vec![Feature {
                code: "run".into(),
                explain: "测试".into(),
                icon: "test".into(),
                main_hide: None,
                cmds: vec![
                    FeatureCmd::Keyword("Test Plugin".into()),
                    FeatureCmd::Keyword("test".into()),
                    FeatureCmd::Matcher(CmdMatcher {
                        match_type: "regex".into(),
                        label: String::new(),
                        match_pattern: MatchField::Pattern(r"^test$".into()),
                        exclude: None,
                        min_length: None,
                        max_length: None,
                        file_type: None,
                        extensions: None,
                    }),
                ],
            }],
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
