// @author ixxxxoooo
//! 内存搜索引擎，支持插件动态注册、模糊匹配与中文关键词
//!
//! 性能优化：
//! 1. RwLock 替代 Mutex — 搜索（读）不阻塞其他搜索
//! 2. 预计算 lowercase 字段 — 避免每次搜索重复 to_lowercase
//! 3. 减少 fuzzy 匹配次数 — 仅对 query_lower 匹配一次
//! 4. 缓存编译后的 Regex — 避免每次 content_match 重新编译
//! 5. 优先 contains 快速筛选 — 命中后跳过昂贵的 fuzzy

use crate::models::{AppInfo, FeatureCmd, PluginManifest, SearchItem};
use fuzzy_matcher::skim::SkimMatcherV2;
use fuzzy_matcher::FuzzyMatcher;
use pinyin::ToPinyin;
use std::collections::{BTreeMap, HashSet};
use std::sync::{OnceLock, RwLock};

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
    /// 前缀索引：前 1~3 字符 -> 条目下标列表，用于快速筛选候选
    prefix_index: BTreeMap<String, Vec<usize>>,
    /// 缓存的模糊匹配器
    fuzzy_matcher: SkimMatcherV2,
}

static SEARCH_ENGINE: OnceLock<RwLock<SearchEngine>> = OnceLock::new();

impl SearchEngine {
    /// 创建空的搜索引擎
    pub fn new() -> Self {
        Self {
            items: Vec::new(),
            prefix_index: BTreeMap::new(),
            fuzzy_matcher: SkimMatcherV2::default(),
        }
    }

    /// 为字符串建立前缀索引条目（前 1~3 字符）
    fn index_string_prefixes(&mut self, idx: usize, s: &str) {
        let chars: Vec<char> = s.chars().collect();
        if chars.is_empty() {
            return;
        }
        let max_len = 3.min(chars.len());
        for len in 1..=max_len {
            let prefix: String = chars[..len].iter().collect();
            self.prefix_index.entry(prefix).or_default().push(idx);
        }
    }

    /// 重建前缀索引（items 变更后调用）
    fn rebuild_prefix_index(&mut self) {
        self.prefix_index.clear();
        let len = self.items.len();
        for idx in 0..len {
            let title_lower = self.items[idx].title_lower.clone();
            let subtitle_lower = self.items[idx].subtitle_lower.clone();
            let keywords_lower = self.items[idx].keywords_lower.clone();
            let pinyin_full = self.items[idx].pinyin_full.clone();
            let pinyin_initials = self.items[idx].pinyin_initials.clone();

            self.index_string_prefixes(idx, &title_lower);
            self.index_string_prefixes(idx, &subtitle_lower);
            for kw in &keywords_lower {
                self.index_string_prefixes(idx, kw);
            }
            self.index_string_prefixes(idx, &pinyin_full);
            self.index_string_prefixes(idx, &pinyin_initials);
        }
    }

    /// 根据查询前缀缩小候选条目下标；无命中时返回 None（回退全量扫描）
    fn candidate_indices(&self, query_lower: &str) -> Option<Vec<usize>> {
        if query_lower.is_empty() {
            return None;
        }

        let mut candidates = HashSet::new();
        let q_chars: Vec<char> = query_lower.chars().collect();
        let max_len = 3.min(q_chars.len());

        // 精确前缀键查找
        for len in (1..=max_len).rev() {
            let prefix: String = q_chars[..len].iter().collect();
            if let Some(indices) = self.prefix_index.get(&prefix) {
                candidates.extend(indices.iter().copied());
            }
        }

        // 范围扫描：索引键以 query 为前缀
        if candidates.is_empty() {
            let start = query_lower.to_string();
            let mut end_chars: Vec<char> = query_lower.chars().collect();
            if let Some(last) = end_chars.last_mut() {
                *last = char::from_u32(*last as u32 + 1).unwrap_or('\u{FFFF}');
            }
            let end: String = end_chars.into_iter().collect();
            for (_, indices) in self.prefix_index.range(start..end) {
                candidates.extend(indices.iter().copied());
            }
        }

        if candidates.is_empty() {
            None
        } else {
            let mut list: Vec<usize> = candidates.into_iter().collect();
            list.sort_unstable();
            list.dedup();
            Some(list)
        }
    }

    /// 创建索引项，预计算 lowercase / 拼音字段
    fn make_indexed(item: SearchItem) -> IndexedItem {
        let title_lower = item.title.to_lowercase();
        let subtitle_lower = item.subtitle.to_lowercase();
        let keywords_lower: Vec<String> = item.keywords.iter().map(|k| k.to_lowercase()).collect();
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
        self.rebuild_prefix_index();
    }

    /// 移除指定插件的动态项（item_type = web-quick）
    ///
    /// # 参数
    /// - `plugin_id`: 插件 ID
    pub fn unregister_plugin_dynamic(&mut self, plugin_id: &str) {
        self.items.retain(|idx| {
            !(idx.item.plugin_id.as_deref() == Some(plugin_id) && idx.item.item_type == "web-quick")
        });
        self.rebuild_prefix_index();
    }

    /// 将插件 manifest 转换为搜索项列表（与注册索引共用同一规则）
    ///
    /// 每个 feature 生成一条搜索项：
    /// - 单 feature 插件 id 为插件 id，多 feature 为 "pluginId:code"
    /// - 标题取第一个字符串关键词，回退为 feature.code
    /// - 图标优先 feature 级别，回退为 manifest 级别
    ///
    /// # 参数
    /// - `manifest`: 插件配置文件
    ///
    /// # 返回值
    /// 该插件的搜索项列表
    pub fn plugin_manifest_to_items(manifest: &PluginManifest) -> Vec<SearchItem> {
        let mut items = Vec::with_capacity(manifest.features.len());
        for feature in &manifest.features {
            // 从 cmds 提取关键词（字符串）
            let mut keywords: Vec<String> = Vec::new();
            for cmd in &feature.cmds {
                if let FeatureCmd::Keyword(kw) = cmd {
                    keywords.push(kw.clone());
                }
            }

            // 插件名称 / ID 也纳入关键词，避免仅依赖 cmds 时漏搜
            if !manifest.name.is_empty()
                && !keywords
                    .iter()
                    .any(|k| k.eq_ignore_ascii_case(&manifest.name))
            {
                keywords.push(manifest.name.clone());
            }
            if !manifest.id.is_empty()
                && !keywords
                    .iter()
                    .any(|k| k.eq_ignore_ascii_case(&manifest.id))
            {
                keywords.push(manifest.id.clone());
            }

            // 第一个关键词作为标题，所有关键词作为搜索词
            let title = keywords
                .first()
                .cloned()
                .unwrap_or_else(|| feature.code.clone());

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

            items.push(SearchItem {
                id: item_id,
                title,
                subtitle: feature.explain.clone(),
                icon,
                item_type: "plugin".to_string(),
                keywords,
                score: 0,
                plugin_id: Some(manifest.id.clone()),
            });
        }
        items
    }

    /// 注册插件到搜索索引（从 features 提取搜索项）
    ///
    /// # 参数
    /// - `manifest`: 插件配置文件
    pub fn register_plugin(&mut self, manifest: &PluginManifest) {
        log::info!("注册插件到搜索索引: {}", manifest.id);
        self.unregister_plugin(&manifest.id);

        for item in Self::plugin_manifest_to_items(manifest) {
            self.items.push(Self::make_indexed(item));
        }
        self.rebuild_prefix_index();
    }

    /// 批量注册插件到搜索索引（启动时使用，仅在最后重建一次前缀索引）
    ///
    /// # 参数
    /// - `manifests`: 插件配置列表
    pub fn register_plugins_batch(&mut self, manifests: &[PluginManifest]) {
        log::info!("批量注册 {} 个插件到搜索索引", manifests.len());
        for manifest in manifests {
            // 先移除旧条目（不触发索引重建）
            self.items
                .retain(|idx| idx.item.plugin_id.as_deref() != Some(&manifest.id));

            for item in Self::plugin_manifest_to_items(manifest) {
                self.items.push(Self::make_indexed(item));
            }
        }
        // 最后统一重建一次前缀索引
        self.rebuild_prefix_index();
        log::info!("批量搜索索引注册完成");
    }

    /// 从搜索索引移除指定插件
    ///
    /// # 参数
    /// - `plugin_id`: 插件 ID
    pub fn unregister_plugin(&mut self, plugin_id: &str) {
        let before = self.items.len();
        self.items
            .retain(|idx| idx.item.plugin_id.as_deref() != Some(plugin_id));
        let removed = before - self.items.len();
        if removed > 0 {
            log::info!("从搜索索引移除插件 {plugin_id}，共 {removed} 条");
        }
        self.rebuild_prefix_index();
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
        self.rebuild_prefix_index();
    }

    /// 从搜索索引移除所有应用条目
    pub fn unregister_apps(&mut self) {
        let before = self.items.len();
        self.items.retain(|idx| idx.item.item_type != "app");
        let removed = before - self.items.len();
        if removed > 0 {
            log::info!("从搜索索引移除应用条目，共 {removed} 条");
        }
        self.rebuild_prefix_index();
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
        self.rebuild_prefix_index();
    }

    /// 执行搜索，按匹配分数降序排列
    ///
    /// # 参数
    /// - `query`: 搜索关键词
    ///
    /// # 返回值
    /// 匹配结果列表（条数由 settings.result_count 控制，默认 10）
    pub fn search(&self, query: &str) -> Vec<SearchItem> {
        let start = std::time::Instant::now();
        let query = query.trim();

        // 空查询返回空列表（由前端「最近使用」决定是否展示）
        if query.is_empty() {
            log::debug!("空查询搜索完成，返回 0 条，耗时 {:?}", start.elapsed());
            return Vec::new();
        }

        let query_lower = query.to_lowercase();
        let candidates = self.candidate_indices(&query_lower);

        // 对单条索引项打分
        let score_item = |idx: &IndexedItem| -> Option<SearchItem> {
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
                if let Some(score) = self
                    .fuzzy_matcher
                    .fuzzy_match(&idx.title_lower, &query_lower)
                {
                    best_score = best_score.max(score);
                }

                if best_score == 0 {
                    if let Some(score) = self
                        .fuzzy_matcher
                        .fuzzy_match(&idx.pinyin_full, &query_lower)
                    {
                        best_score = best_score.max(score);
                    }
                }

                if best_score == 0 {
                    if let Some(score) = self
                        .fuzzy_matcher
                        .fuzzy_match(&idx.subtitle_lower, &query_lower)
                    {
                        best_score = best_score.max(score);
                    }
                }

                if best_score == 0 {
                    for kw in &idx.keywords_lower {
                        if let Some(score) = self.fuzzy_matcher.fuzzy_match(kw, &query_lower) {
                            best_score = best_score.max(score);
                            if best_score > 50 {
                                break;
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
        };

        // 前缀索引缩小候选集；无命中时回退全量扫描（兼容 fuzzy）
        let mut results: Vec<SearchItem> = match &candidates {
            Some(indices) if !indices.is_empty() => indices
                .iter()
                .filter_map(|&i| self.items.get(i))
                .filter_map(&score_item)
                .collect(),
            _ => self.items.iter().filter_map(&score_item).collect(),
        };

        // 前缀候选均未得分时回退全量，避免漏掉纯 fuzzy 命中
        if candidates.as_ref().is_some_and(|c| !c.is_empty()) && results.is_empty() {
            results = self.items.iter().filter_map(&score_item).collect();
        }

        results.sort_by(|a, b| b.score.cmp(&a.score));

        let limit = crate::services::settings_service::get_setting("result_count")
            .and_then(|v| v.parse::<usize>().ok())
            .unwrap_or(10);
        results.truncate(limit);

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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AppInfo, CmdMatcher, Feature, FeatureCmd, MatchField};
    use crate::services::plugin_manager::PluginManager;
    use crate::storage::database;

    /// 初始化测试数据库（register_settings / search 会读取设置项）
    fn ensure_test_db() {
        database::ensure_test_db();
    }

    /// 创建已注册全部内置插件的测试引擎
    fn create_engine_with_plugins() -> SearchEngine {
        ensure_test_db();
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

    /// 搜索「时钟」应命中翻页时钟插件
    #[test]
    fn test_clock_search() {
        let engine = create_engine_with_plugins();
        let results = engine.search("时钟");
        assert!(!results.is_empty(), "搜索「时钟」应有结果");
        assert!(
            results
                .iter()
                .any(|r| r.id == "flip-clock" || r.plugin_id.as_deref() == Some("flip-clock")),
            "应命中 flip-clock，实际: {:?}",
            results.iter().map(|r| &r.id).collect::<Vec<_>>()
        );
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
        ensure_test_db();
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

        engine.unregister_plugin("test-plugin");
        assert!(engine.search("test").is_empty());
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
    fn test_plugin_manifest_to_items() {
        let manifest = PluginManifest {
            id: "multi".into(),
            name: "Multi".into(),
            main: "index.html".into(),
            logo: None,
            version: "1.0.0".into(),
            author: "ixxxxoooo".into(),
            description: "测试".into(),
            icon: "plugin-icon".into(),
            category: None,
            permissions: vec![],
            plugin_setting: None,
            background: None,
            features: vec![
                Feature {
                    code: "a".into(),
                    explain: "功能A".into(),
                    icon: "feature-a".into(),
                    main_hide: None,
                    cmds: vec![FeatureCmd::Keyword("A工具".into())],
                },
                Feature {
                    code: "b".into(),
                    explain: String::new(),
                    icon: String::new(),
                    main_hide: None,
                    cmds: vec![FeatureCmd::Keyword("B工具".into())],
                },
            ],
        };

        let items = SearchEngine::plugin_manifest_to_items(&manifest);
        // 多 feature：id 为 pluginId:code
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].id, "multi:a");
        assert_eq!(items[1].id, "multi:b");
        // 标题取第一个关键词
        assert_eq!(items[0].title, "A工具");
        // 图标 feature 优先、回退 manifest
        assert_eq!(items[0].icon, "feature-a");
        assert_eq!(items[1].icon, "plugin-icon");
        // 均为插件类型且带 plugin_id
        assert_eq!(items[0].item_type, "plugin");
        assert_eq!(items[0].plugin_id.as_deref(), Some("multi"));

        // 单 feature：id 为插件 id
        let single = PluginManifest {
            features: vec![Feature {
                code: "run".into(),
                explain: "说明".into(),
                icon: String::new(),
                main_hide: None,
                cmds: vec![FeatureCmd::Keyword("运行".into())],
            }],
            ..manifest
        };
        let single_items = SearchEngine::plugin_manifest_to_items(&single);
        assert_eq!(single_items.len(), 1);
        assert_eq!(single_items[0].id, "multi");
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
        ensure_test_db();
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
        ensure_test_db();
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
