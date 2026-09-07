// @author ygw
//! 插件管理服务 — 内置插件扫描、状态持久化与内容匹配

use crate::models::{CmdMatcher, ContentMatchResult, Feature, FeatureCmd, MatchField, PluginInfo, PluginManifest};
use crate::services::search_engine::{get_search_engine, register_settings_item};
use crate::storage::database;
use log::info;
use regex::Regex;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

/// 插件管理器实例
pub struct PluginManager {
    pub(crate) plugins: Vec<PluginInfo>,
}

static PLUGIN_MANAGER: OnceLock<Mutex<PluginManager>> = OnceLock::new();

impl PluginManager {
    /// 创建空的插件管理器
    pub fn new() -> Self {
        Self {
            plugins: Vec::new(),
        }
    }

    /// 获取内置插件目录
    ///
    /// # 返回值
    /// - 若当前可执行文件位于 `.app/Contents/MacOS/`，优先使用 bundle 内 `Resources/plugins`
    /// - 兼容旧包路径 `Resources/_up_/plugins`（由 `../plugins` 资源映射产生）
    /// - 开发环境回退到项目根目录 `plugins/`
    pub(crate) fn builtin_plugins_dir() -> PathBuf {
        if let Some(bundle_dir) = Self::bundle_plugins_dir() {
            return bundle_dir;
        }

        // 开发环境：CARGO_MANIFEST_DIR 指向 src-tauri/，上一层就是项目根目录
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("plugins")
    }

    /// 解析 macOS `.app` bundle 内的内置插件目录
    ///
    /// # 返回值
    /// 找到则返回插件目录；非 app bundle 运行时返回 None
    fn bundle_plugins_dir() -> Option<PathBuf> {
        let exe = std::env::current_exe().ok()?;
        let macos_dir = exe.parent()?;
        if macos_dir.file_name()?.to_str()? != "MacOS" {
            return None;
        }
        let contents_dir = macos_dir.parent()?;
        if contents_dir.file_name()?.to_str()? != "Contents" {
            return None;
        }
        let resources = contents_dir.join("Resources");

        // 正确打包路径：Contents/Resources/plugins
        let plugins = resources.join("plugins");
        if plugins.exists() {
            return Some(plugins);
        }
        // 兼容旧 DMG：tauri 将 ../plugins 打成 Contents/Resources/_up_/plugins
        let legacy = resources.join("_up_").join("plugins");
        if legacy.exists() {
            return Some(legacy);
        }
        // 仍返回期望路径，便于日志诊断「扫到 0 个插件」
        Some(plugins)
    }

    /// 获取第三方插件目录（用户数据目录）
    ///
    /// # 返回值
    /// `~/.fasty/plugins` 路径
    pub fn user_plugins_dir() -> PathBuf {
        let home = std::env::var("HOME").unwrap_or_default();
        PathBuf::from(home).join(".fasty/plugins")
    }

    /// 扫描所有插件目录，读取 plugin.json
    ///
    /// # 返回值
    /// 所有已发现插件的 manifest 列表
    pub fn scan_all_plugins() -> Vec<PluginManifest> {
        let mut manifests = Vec::new();
        let mut seen_ids = HashMap::new();

        let builtin_dir = Self::builtin_plugins_dir();
        log::info!("扫描内置插件目录: {}", builtin_dir.display());
        if builtin_dir.exists() {
            for manifest in Self::scan_directory(&builtin_dir) {
                seen_ids.insert(manifest.id.clone(), manifests.len());
                manifests.push(manifest);
            }
        }

        let user_dir = Self::user_plugins_dir();
        log::info!("扫描用户插件目录: {}", user_dir.display());
        if user_dir.exists() {
            for manifest in Self::scan_directory(&user_dir) {
                if let Some(&idx) = seen_ids.get(&manifest.id) {
                    manifests[idx] = manifest;
                } else {
                    seen_ids.insert(manifest.id.clone(), manifests.len());
                    manifests.push(manifest);
                }
            }
        }

        log::info!("共扫描到 {} 个插件", manifests.len());
        manifests
    }

    /// 扫描单个目录下的所有插件
    ///
    /// # 参数
    /// - `dir`: 插件根目录
    ///
    /// # 返回值
    /// 该目录下所有有效插件 manifest
    fn scan_directory(dir: &Path) -> Vec<PluginManifest> {
        let mut manifests = Vec::new();

        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    let plugin_json = path.join("plugin.json");
                    if plugin_json.exists() {
                        match Self::read_manifest(&plugin_json) {
                            Ok(manifest) => {
                                log::info!("加载插件: {} v{}", manifest.name, manifest.version);
                                manifests.push(manifest);
                            }
                            Err(e) => {
                                log::error!(
                                    "加载插件 plugin.json 失败 {}: {e}",
                                    plugin_json.display()
                                );
                            }
                        }
                    }
                }
            }
        }

        manifests
    }

    /// 读取单个 plugin.json
    ///
    /// # 参数
    /// - `path`: plugin.json 文件路径
    ///
    /// # 返回值
    /// 解析后的插件 manifest（icon 自动从 features[0].icon 填充）
    pub fn read_manifest(path: &Path) -> Result<PluginManifest, String> {
        let content = std::fs::read_to_string(path).map_err(|e| format!("读取文件失败: {e}"))?;
        let mut manifest: PluginManifest = serde_json::from_str(&content)
            .map_err(|e| format!("解析 JSON 失败: {e}"))?;

        // icon 为空时自动从 features[0].icon 填充
        if manifest.icon.is_empty() {
            if let Some(first) = manifest.features.first() {
                if !first.icon.is_empty() {
                    manifest.icon = first.icon.clone();
                }
            }
        }

        Ok(manifest)
    }

    /// 判断插件是否为内置类型（main 以 .vue 结尾）
    ///
    /// # 参数
    /// - `manifest`: 插件 manifest
    ///
    /// # 返回值
    /// true 表示内置插件
    pub fn is_builtin(manifest: &PluginManifest) -> bool {
        manifest.main.ends_with(".vue")
    }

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
        ]
    }

    /// 从数据库加载插件状态并合并内置插件清单
    ///
    /// # 参数
    /// - 无（使用全局数据库连接）
    ///
    /// # 返回值
    /// 无
    pub fn init(&mut self) {
        log::info!("开始初始化插件管理器");
        let scanned = Self::scan_all_plugins();
        let manifests = if scanned.is_empty() {
            log::warn!("未找到 manifest 文件，使用硬编码内置插件");
            Self::scan_builtin_plugins_fallback()
        } else {
            scanned
        };
        let db_states = Self::load_db_states();

        self.plugins = manifests
            .into_iter()
            .map(|manifest| {
                let (enabled, installed) = db_states
                    .get(&manifest.id)
                    .copied()
                    .unwrap_or((true, true));
                let builtin = Self::is_builtin(&manifest);

                PluginInfo {
                    manifest,
                    enabled,
                    installed,
                    builtin,
                }
            })
            .collect();

        // 确保 DB 中存在所有内置插件记录（单事务批量写入，提升启动性能）
        let _ = database::with_transaction(|tx| {
            for plugin in &self.plugins {
                let enabled_val: i64 = if plugin.enabled { 1 } else { 0 };
                let installed_val: i64 = if plugin.installed { 1 } else { 0 };
                tx.execute(
                    "INSERT INTO plugins (id, name, enabled, installed, updated_at)
                     VALUES (?1, ?2, ?3, ?4, CURRENT_TIMESTAMP)
                     ON CONFLICT(id) DO UPDATE SET
                       name = excluded.name,
                       enabled = excluded.enabled,
                       installed = excluded.installed,
                       updated_at = CURRENT_TIMESTAMP",
                    rusqlite::params![
                        &plugin.manifest.id,
                        &plugin.manifest.name,
                        enabled_val,
                        installed_val
                    ],
                )?;
            }
            Ok(())
        });

        info!("插件管理器初始化完成，共 {} 个插件", self.plugins.len());
    }

    /// 从数据库读取所有插件的启用/安装状态
    fn load_db_states() -> HashMap<String, (bool, bool)> {
        let rows = database::query(
            "SELECT id, enabled, installed FROM plugins",
            &[],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, i64>(1)? != 0,
                    row.get::<_, i64>(2)? != 0,
                ))
            },
        )
        .unwrap_or_default();

        rows.into_iter()
            .map(|(id, enabled, installed)| (id, (enabled, installed)))
            .collect()
    }

    /// 写入或更新插件记录到数据库
    fn upsert_plugin_record(id: &str, name: &str, enabled: bool, installed: bool) {
        let enabled_val: i64 = if enabled { 1 } else { 0 };
        let installed_val: i64 = if installed { 1 } else { 0 };
        let _ = database::execute(
            "INSERT INTO plugins (id, name, enabled, installed, updated_at)
             VALUES (?1, ?2, ?3, ?4, CURRENT_TIMESTAMP)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               enabled = excluded.enabled,
               installed = excluded.installed,
               updated_at = CURRENT_TIMESTAMP",
            &[&id, &name, &enabled_val, &installed_val],
        );
    }

    /// 获取所有插件列表
    ///
    /// # 返回值
    /// 当前所有插件信息（含运行时状态）
    pub fn get_plugin_list(&self) -> Vec<PluginInfo> {
        self.plugins.clone()
    }

    /// 根据 ID 获取单个插件
    ///
    /// # 参数
    /// - `id`: 插件 ID
    ///
    /// # 返回值
    /// 匹配的插件信息，不存在则返回 None
    #[allow(dead_code)]
    pub fn get_plugin(&self, id: &str) -> Option<PluginInfo> {
        self.plugins.iter().find(|p| p.manifest.id == id).cloned()
    }

    /// 启用指定插件
    ///
    /// # 参数
    /// - `id`: 插件 ID
    ///
    /// # 返回值
    /// 成功 Ok(())，失败返回错误信息
    pub fn enable_plugin(&mut self, id: &str) -> Result<(), String> {
        log::info!("启用插件: {id}");
        let manifest = {
            let plugin = self
                .plugins
                .iter_mut()
                .find(|p| p.manifest.id == id)
                .ok_or_else(|| format!("插件不存在: {id}"))?;

            if !plugin.installed {
                return Err(format!("插件未安装: {id}"));
            }

            plugin.enabled = true;
            Self::upsert_plugin_record(id, &plugin.manifest.name, true, plugin.installed);
            plugin.manifest.clone()
        };

        let engine = get_search_engine();
        let mut engine = engine.write().map_err(|e| e.to_string())?;
        engine.register_plugin(&manifest);

        Ok(())
    }

    /// 禁用指定插件
    ///
    /// # 参数
    /// - `id`: 插件 ID
    ///
    /// # 返回值
    /// 成功 Ok(())，失败返回错误信息
    pub fn disable_plugin(&mut self, id: &str) -> Result<(), String> {
        log::info!("禁用插件: {id}");
        let plugin = self
            .plugins
            .iter_mut()
            .find(|p| p.manifest.id == id)
            .ok_or_else(|| format!("插件不存在: {id}"))?;

        plugin.enabled = false;
        Self::upsert_plugin_record(id, &plugin.manifest.name, false, plugin.installed);

        let engine = get_search_engine();
        let mut engine = engine.write().map_err(|e| e.to_string())?;
        engine.unregister_plugin(id);

        Ok(())
    }

    /// 卸载指定插件
    ///
    /// # 参数
    /// - `id`: 插件 ID
    ///
    /// # 返回值
    /// 成功 Ok(())，失败返回错误信息
    pub fn uninstall_plugin(&mut self, id: &str) -> Result<(), String> {
        log::info!("卸载插件: {id}");
        let plugin = self
            .plugins
            .iter_mut()
            .find(|p| p.manifest.id == id)
            .ok_or_else(|| format!("插件不存在: {id}"))?;

        if Self::is_builtin(&plugin.manifest) {
            plugin.enabled = false;
            plugin.installed = false;
            Self::upsert_plugin_record(id, &plugin.manifest.name, false, false);
        } else {
            let _ = database::execute("DELETE FROM plugins WHERE id = ?1", &[&id]);
            self.plugins.retain(|p| p.manifest.id != id);
        }

        let engine = get_search_engine();
        let mut engine = engine.write().map_err(|e| e.to_string())?;
        engine.unregister_plugin(id);

        let mgr = crate::services::background_worker::get_worker_manager();
        if let Ok(mut mgr) = mgr.lock() {
            mgr.remove_plugin_tasks(id);
        }

        Ok(())
    }

    /// 注册一个新安装的第三方插件
    ///
    /// # 参数
    /// - `manifest`: 插件 manifest
    ///
    /// # 返回值
    /// 成功 Ok(())，失败返回错误信息
    pub fn register_new_plugin(&mut self, manifest: PluginManifest) -> Result<(), String> {
        if self.plugins.iter().any(|p| p.manifest.id == manifest.id) {
            return Err(format!("插件 {} 已注册", manifest.id));
        }

        Self::upsert_plugin_record(&manifest.id, &manifest.name, true, true);

        let engine = get_search_engine();
        let mut engine = engine.write().map_err(|e| e.to_string())?;
        engine.register_plugin(&manifest);

        let builtin = Self::is_builtin(&manifest);
        self.plugins.push(PluginInfo {
            manifest,
            enabled: true,
            installed: true,
            builtin,
        });

        Ok(())
    }

    /// 重新安装指定插件
    ///
    /// # 参数
    /// - `id`: 插件 ID
    ///
    /// # 返回值
    /// 成功 Ok(())，失败返回错误信息
    pub fn reinstall_plugin(&mut self, id: &str) -> Result<(), String> {
        log::info!("重新安装插件: {id}");
        let manifest = {
            let plugin = self
                .plugins
                .iter_mut()
                .find(|p| p.manifest.id == id)
                .ok_or_else(|| format!("插件不存在: {id}"))?;

            plugin.installed = true;
            plugin.enabled = true;
            Self::upsert_plugin_record(id, &plugin.manifest.name, true, true);
            plugin.manifest.clone()
        };

        let engine = get_search_engine();
        let mut engine = engine.write().map_err(|e| e.to_string())?;
        engine.register_plugin(&manifest);

        Ok(())
    }

    /// 根据文本内容匹配插件（从 features[].cmds 中提取匹配指令）
    ///
    /// # 参数
    /// - `text`: 待匹配的文本内容
    ///
    /// # 返回值
    /// 第一个匹配的 plugin_id，无匹配则 None
    pub fn match_content(&self, text: &str) -> Option<String> {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return None;
        }

        // 第一轮：匹配精确类型（regex / img / files），优先级高
        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type != "over" && Self::matches_content(trimmed, matcher) {
                            return Some(plugin.manifest.id.clone());
                        }
                    }
                }
            }
        }

        // 第二轮：匹配泛文本类型（over），优先级低
        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type == "over" && Self::matches_content(trimmed, matcher) {
                            return Some(plugin.manifest.id.clone());
                        }
                    }
                }
            }
        }

        None
    }

    /// 判断文本是否匹配指定规则 — 委托给统一 content_matcher 模块
    fn matches_content(text: &str, matcher: &CmdMatcher) -> bool {
        crate::services::content_matcher::matches_content(text, matcher)
    }

    /// 匹配所有符合条件的内容匹配结果（返回全部匹配，用于超级面板/文件拖入等）
    ///
    /// # 参数
    /// - `text`: 待匹配的文本内容
    ///
    /// # 返回值
    /// 所有匹配结果列表（精确类型优先，over 类型在后）
    pub fn match_content_all(&self, text: &str) -> Vec<ContentMatchResult> {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return Vec::new();
        }

        let mut results = Vec::new();

        // 第一轮：匹配精确类型（regex / img / files），优先级高
        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type != "over" && Self::matches_content(trimmed, matcher) {
                            results.push(ContentMatchResult {
                                plugin_id: plugin.manifest.id.clone(),
                                feature_code: feature.code.clone(),
                                match_type: matcher.match_type.clone(),
                                label: if matcher.label.is_empty() {
                                    feature.explain.clone()
                                } else {
                                    matcher.label.clone()
                                },
                                plugin_name: plugin.manifest.name.clone(),
                                plugin_icon: if feature.icon.is_empty() {
                                    plugin.manifest.icon.clone()
                                } else {
                                    feature.icon.clone()
                                },
                            });
                        }
                    }
                }
            }
        }

        // 第二轮：匹配泛文本类型（over），优先级低
        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type == "over" && Self::matches_content(trimmed, matcher) {
                            results.push(ContentMatchResult {
                                plugin_id: plugin.manifest.id.clone(),
                                feature_code: feature.code.clone(),
                                match_type: matcher.match_type.clone(),
                                label: if matcher.label.is_empty() {
                                    feature.explain.clone()
                                } else {
                                    matcher.label.clone()
                                },
                                plugin_name: plugin.manifest.name.clone(),
                                plugin_icon: if feature.icon.is_empty() {
                                    plugin.manifest.icon.clone()
                                } else {
                                    feature.icon.clone()
                                },
                            });
                        }
                    }
                }
            }
        }

        results
    }

    /// 匹配文件列表（files 类型专用）
    ///
    /// # 参数
    /// - `paths`: 文件路径列表
    ///
    /// # 返回值
    /// 所有匹配的插件功能
    pub fn match_files(&self, paths: &[String]) -> Vec<ContentMatchResult> {
        if paths.is_empty() {
            return Vec::new();
        }

        let mut results = Vec::new();

        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type == "files" && Self::matches_file_list(paths, matcher) {
                            results.push(ContentMatchResult {
                                plugin_id: plugin.manifest.id.clone(),
                                feature_code: feature.code.clone(),
                                match_type: "files".into(),
                                label: if matcher.label.is_empty() {
                                    feature.explain.clone()
                                } else {
                                    matcher.label.clone()
                                },
                                plugin_name: plugin.manifest.name.clone(),
                                plugin_icon: if feature.icon.is_empty() {
                                    plugin.manifest.icon.clone()
                                } else {
                                    feature.icon.clone()
                                },
                            });
                        }
                    }
                }
            }
        }

        results
    }

    /// 判断文件列表是否匹配 files 类型规则
    fn matches_file_list(paths: &[String], matcher: &CmdMatcher) -> bool {
        if matcher.match_type != "files" {
            return false;
        }

        // 检查文件数量限制
        if let Some(max) = matcher.max_length {
            if paths.len() > max {
                return false;
            }
        }
        if let Some(min) = matcher.min_length {
            if paths.len() < min {
                return false;
            }
        }

        // 每个文件都需要满足类型和扩展名要求
        for path_str in paths {
            let path = std::path::Path::new(path_str);
            if !path.exists() {
                return false;
            }

            // 检查文件类型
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

            // 检查扩展名
            if let Some(ref exts) = matcher.extensions {
                if let Some(ext) = path.extension() {
                    let ext_str = ext.to_string_lossy().to_lowercase();
                    if !exts.iter().any(|e| e.to_lowercase() == ext_str) {
                        return false;
                    }
                } else {
                    return false;
                }
            }
        }

        true
    }

    /// 匹配图片（img 类型专用，用于剪贴板图片粘贴）
    ///
    /// # 返回值
    /// 所有声明了 img 类型匹配的插件功能
    pub fn match_image(&self) -> Vec<ContentMatchResult> {
        let mut results = Vec::new();

        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type == "img" {
                            results.push(ContentMatchResult {
                                plugin_id: plugin.manifest.id.clone(),
                                feature_code: feature.code.clone(),
                                match_type: "img".into(),
                                label: if matcher.label.is_empty() {
                                    feature.explain.clone()
                                } else {
                                    matcher.label.clone()
                                },
                                plugin_name: plugin.manifest.name.clone(),
                                plugin_icon: if feature.icon.is_empty() {
                                    plugin.manifest.icon.clone()
                                } else {
                                    feature.icon.clone()
                                },
                            });
                        }
                    }
                }
            }
        }

        results
    }

    /// 匹配当前活动窗口（window 类型专用）
    ///
    /// # 参数
    /// - `window_info`: 活动窗口信息
    ///
    /// # 返回值
    /// 所有匹配当前窗口的插件功能
    pub fn match_window(&self, window_info: &crate::models::ActiveWindowInfo) -> Vec<ContentMatchResult> {
        let mut results = Vec::new();

        for plugin in &self.plugins {
            if !plugin.enabled || !plugin.installed {
                continue;
            }
            for feature in &plugin.manifest.features {
                for cmd in &feature.cmds {
                    if let FeatureCmd::Matcher(matcher) = cmd {
                        if matcher.match_type == "window" {
                            if let Some(wm) = matcher.match_pattern.as_window_match() {
                                if Self::matches_window(window_info, wm) {
                                    results.push(ContentMatchResult {
                                        plugin_id: plugin.manifest.id.clone(),
                                        feature_code: feature.code.clone(),
                                        match_type: "window".into(),
                                        label: if matcher.label.is_empty() {
                                            feature.explain.clone()
                                        } else {
                                            matcher.label.clone()
                                        },
                                        plugin_name: plugin.manifest.name.clone(),
                                        plugin_icon: if feature.icon.is_empty() {
                                            plugin.manifest.icon.clone()
                                        } else {
                                            feature.icon.clone()
                                        },
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }

        results
    }

    /// 判断活动窗口是否匹配 WindowMatch 规则
    fn matches_window(info: &crate::models::ActiveWindowInfo, wm: &crate::models::WindowMatch) -> bool {
        // 匹配应用名/文件名
        if !wm.app.is_empty() {
            let app_matched = wm.app.iter().any(|app| {
                let app_lower = app.to_lowercase();
                info.app_name.to_lowercase().contains(&app_lower)
                    || info.app_file.to_lowercase().contains(&app_lower)
                    || info.bundle_id.as_ref().map(|b| b.to_lowercase().contains(&app_lower)).unwrap_or(false)
            });
            if !app_matched {
                return false;
            }
        }

        // 匹配窗口标题（支持正则）
        if let Some(ref title_pattern) = wm.title {
            if title_pattern.starts_with('/') {
                // 正则模式："/^GitHub.*/"
                let trimmed = title_pattern.trim_matches('/');
                // 去掉尾部的 flags（如 i）
                let (pattern, _flags) = if let Some(pos) = trimmed.rfind('/') {
                    (&trimmed[..pos], &trimmed[pos + 1..])
                } else {
                    (trimmed, "")
                };
                if let Ok(re) = Regex::new(pattern) {
                    if !re.is_match(&info.window_title) {
                        return false;
                    }
                } else {
                    return false;
                }
            } else {
                // 纯文本包含匹配
                if !info.window_title.to_lowercase().contains(&title_pattern.to_lowercase()) {
                    return false;
                }
            }
        }

        true
    }
}

impl Default for PluginManager {
    fn default() -> Self {
        Self::new()
    }
}

/// 获取全局插件管理器实例
pub fn get_plugin_manager() -> &'static Mutex<PluginManager> {
    PLUGIN_MANAGER.get_or_init(|| Mutex::new(PluginManager::new()))
}

/// 判断插件当前是否启用且已安装（用于全局快捷键触发时决定是否跳转）
///
/// # 参数
/// - `id`: 插件 ID
///
/// # 返回值
/// 启用且已安装返回 true
pub fn is_plugin_active(id: &str) -> bool {
    let pm = get_plugin_manager();
    let pm = pm.lock().expect("插件管理器锁被污染");
    pm.get_plugin_list()
        .iter()
        .any(|p| p.manifest.id == id && p.enabled && p.installed)
}

/// 检查插件是否拥有指定权限
///
/// 支持精确匹配和前缀匹配：
/// - 精确匹配: "clipboard.read" 匹配 "clipboard.read"
/// - 前缀匹配: "shell" 匹配 "shell.execute"
/// - 通配符: "filesystem" 匹配 "fs.read" 和 "fs.write"
///
/// # 参数
/// - `plugin_id`: 插件 ID
/// - `permission`: 所需权限标识
///
/// # 返回值
/// true 表示插件拥有该权限
pub fn check_plugin_permission(plugin_id: &str, permission: &str) -> bool {
    let pm = get_plugin_manager();
    let pm = pm.lock().expect("插件管理器锁被污染");
    let plugin = match pm.plugins.iter().find(|p| p.manifest.id == plugin_id) {
        Some(p) => p,
        None => return false,
    };

    let required = permission.to_lowercase();
    for perm in &plugin.manifest.permissions {
        let declared = perm.to_lowercase();
        // 精确匹配
        if declared == required {
            return true;
        }
        // 前缀匹配: "shell" 匹配 "shell.execute"
        if required.starts_with(&declared) && required[declared.len()..].starts_with('.') {
            return true;
        }
        // 反向前缀: "shell.execute" 声明了 → "shell" 需求满足
        if declared.starts_with(&required) && declared[required.len()..].starts_with('.') {
            return true;
        }
        // 特殊映射: "filesystem" 等价于 "fs.read" + "fs.write"
        if declared == "filesystem" && (required.starts_with("fs.") || required == "filesystem") {
            return true;
        }
    }
    false
}

/// 初始化插件管理器并注册搜索引擎索引
pub fn init_plugin_manager() {
    log::info!("开始初始化插件管理器并注册搜索索引");
    let pm = get_plugin_manager();
    let mut pm = pm.lock().expect("插件管理器锁被污染");
    pm.init();

    // 注册设置项到搜索引擎
    register_settings_item();

    // 注册所有已启用且已安装的插件
    let enabled_plugins: Vec<PluginManifest> = pm
        .get_plugin_list()
        .into_iter()
        .filter(|p| p.enabled && p.installed)
        .map(|p| p.manifest)
        .collect();

    drop(pm);

    let engine = get_search_engine();
    let mut engine = engine.write().expect("搜索引擎锁被污染");
    for manifest in enabled_plugins {
        engine.register_plugin(&manifest);
    }

    log::info!("插件搜索索引注册完成");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::database::ensure_test_db;

    #[test]
    fn test_scan_builtin_plugins_fallback() {
        let plugins = PluginManager::scan_builtin_plugins_fallback();
        assert!(plugins.len() >= 4);
        assert!(plugins.iter().any(|p| p.id == "json-formatter"));
        assert!(plugins.iter().any(|p| p.id == "calc-pad"));
        assert!(plugins.iter().any(|p| p.id == "flip-clock"));
        assert!(plugins.iter().any(|p| p.id == "word-counter"));
    }

    #[test]
    fn test_scan_all_plugins_from_plugin_json() {
        let plugins = PluginManager::scan_all_plugins();
        assert!(plugins.len() >= 4);
        assert!(plugins.iter().any(|p| p.id == "json-formatter"));
        assert!(plugins.iter().any(|p| p.id == "base64-codec"));
    }

    #[test]
    fn test_read_plugin_json_formatter() {
        let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("plugins/json-formatter/plugin.json");
        let manifest = PluginManager::read_manifest(&path).expect("读取 plugin.json 失败");
        assert_eq!(manifest.id, "json-formatter");
        assert_eq!(manifest.main, "JsonFormatter.vue");
        assert!(PluginManager::is_builtin(&manifest));
    }

    #[test]
    fn test_match_content_json() {
        ensure_test_db();
        let mut pm = PluginManager::new();
        pm.init();

        assert_eq!(
            pm.match_content(r#"{"key": "value"}"#),
            Some("json-formatter".to_string())
        );
    }

    #[test]
    fn test_match_content_timestamp() {
        ensure_test_db();
        let mut pm = PluginManager::new();
        pm.init();

        let result = pm.match_content("1704067200");
        assert!(result.is_some());
        let id = result.unwrap();
        assert!(
            id == "timestamp-converter" || id == "calc-pad",
            "期望 timestamp-converter 或 calc-pad, 实际: {id}"
        );
    }

    #[test]
    fn test_enable_disable_plugin() {
        ensure_test_db();
        let mut pm = PluginManager::new();
        pm.init();

        pm.disable_plugin("json-formatter").expect("禁用失败");
        let plugin = pm.get_plugin("json-formatter").unwrap();
        assert!(!plugin.enabled);

        pm.enable_plugin("json-formatter").expect("启用失败");
        let plugin = pm.get_plugin("json-formatter").unwrap();
        assert!(plugin.enabled);
    }

    #[test]
    fn test_uninstall_reinstall_builtin() {
        ensure_test_db();
        let mut pm = PluginManager::new();
        pm.init();

        pm.uninstall_plugin("calc-pad").expect("卸载失败");
        let plugin = pm.get_plugin("calc-pad").unwrap();
        assert!(!plugin.installed);
        assert!(!plugin.enabled);

        pm.reinstall_plugin("calc-pad").expect("重装失败");
        let plugin = pm.get_plugin("calc-pad").unwrap();
        assert!(plugin.installed);
        assert!(plugin.enabled);
    }

    #[test]
    fn test_is_builtin() {
        let vue_manifest = PluginManifest {
            id: "test".into(),
            name: "Test".into(),
            main: "Test.vue".into(),
            logo: None,
            version: "1.0.0".into(),
            author: "ygw".into(),
            description: "test".into(),
            icon: String::new(),
            category: None,
            permissions: vec![],
            plugin_setting: None,
            background: None,
            features: vec![],
        };
        assert!(PluginManager::is_builtin(&vue_manifest));

        let html_manifest = PluginManifest {
            main: "index.html".into(),
            ..vue_manifest.clone()
        };
        assert!(!PluginManager::is_builtin(&html_manifest));
    }
}
