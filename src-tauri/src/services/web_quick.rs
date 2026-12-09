// @author ixxxxoooo
//! 网页快开服务 — 关键字搜索 / 直达链接，支持剪贴板关键字代入
//!
//! 数据存于 plugin_data(web-launcher, data).features
//! URL 中 `%s` 会被替换为搜索关键字（URL encode）

use crate::error::AppResult;
use crate::services::search_engine;
use crate::storage::database;
use arboard::Clipboard;
use serde::{Deserialize, Serialize};
use std::process::Command;
use std::sync::{Mutex, OnceLock};

/// 快开条目
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebQuickFeature {
    pub id: String,
    pub name: String,
    /// 启动器短码，如 bd / gg
    pub keyword: String,
    /// 链接模板，搜索类需含 `%s`
    pub url: String,
    /// search = 需要关键字；link = 直接打开
    pub kind: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_true() -> bool {
    true
}

/// 默认预置（与前端种子一致）
pub fn default_features() -> Vec<WebQuickFeature> {
    vec![
        WebQuickFeature {
            id: "google".into(),
            name: "Google 搜索".into(),
            keyword: "gg".into(),
            url: "https://www.google.com/search?q=%s".into(),
            kind: "search".into(),
            enabled: true,
        },
        WebQuickFeature {
            id: "baidu".into(),
            name: "百度搜索".into(),
            keyword: "bd".into(),
            url: "https://www.baidu.com/s?wd=%s".into(),
            kind: "search".into(),
            enabled: true,
        },
        WebQuickFeature {
            id: "bing".into(),
            name: "Bing 搜索".into(),
            keyword: "bing".into(),
            url: "https://www.bing.com/search?q=%s".into(),
            kind: "search".into(),
            enabled: true,
        },
        WebQuickFeature {
            id: "github".into(),
            name: "GitHub".into(),
            keyword: "gh".into(),
            url: "https://github.com".into(),
            kind: "link".into(),
            enabled: true,
        },
        WebQuickFeature {
            id: "chatgpt".into(),
            name: "ChatGPT".into(),
            keyword: "gpt".into(),
            url: "https://chatgpt.com".into(),
            kind: "link".into(),
            enabled: true,
        },
    ]
}

/// 内存缓存，避免每次快捷键读库
static FEATURE_CACHE: OnceLock<Mutex<Vec<WebQuickFeature>>> = OnceLock::new();

fn cache() -> &'static Mutex<Vec<WebQuickFeature>> {
    FEATURE_CACHE.get_or_init(|| Mutex::new(default_features()))
}

/// 从 plugin_data 解析 features 数组
fn parse_features_from_db() -> Option<Vec<WebQuickFeature>> {
    let raw: Option<String> = database::query_single(
        "SELECT value FROM plugin_data WHERE plugin_id = ?1 AND key = ?2",
        &[&"web-launcher", &"data"],
        |row| row.get(0),
    )
    .ok()
    .flatten();

    let raw = raw?;
    let v: serde_json::Value = serde_json::from_str(&raw).ok()?;
    let features = v.get("features")?;
    serde_json::from_value(features.clone()).ok()
}

/// 加载并刷新缓存（启动 / 前端保存后调用）
pub fn reload_features() -> Vec<WebQuickFeature> {
    let list = parse_features_from_db().unwrap_or_else(default_features);
    if let Ok(mut guard) = cache().lock() {
        *guard = list.clone();
    }
    list
}

/// 获取当前 features（优先缓存）
pub fn get_features() -> Vec<WebQuickFeature> {
    if let Ok(guard) = cache().lock() {
        if !guard.is_empty() {
            return guard.clone();
        }
    }
    reload_features()
}

/// 同步到搜索索引（每个启用条目一条，可被关键字命中）
pub fn sync_search_index() {
    let features = reload_features();
    let engine = search_engine::get_search_engine();
    let mut engine = engine.write().expect("搜索引擎锁被污染");
    engine.unregister_plugin_dynamic("web-launcher");

    for f in features.into_iter().filter(|f| f.enabled) {
        let mut keywords = vec![f.keyword.clone(), f.name.clone()];
        keywords.push(f.id.clone());
        if f.kind == "search" {
            keywords.push("搜索".into());
        }
        engine.register_dynamic_item(crate::models::SearchItem {
            id: format!("web-launcher:{}", f.id),
            title: f.name.clone(),
            subtitle: if f.kind == "search" {
                format!("关键字 {} · 选中文字后快捷键即可搜索", f.keyword)
            } else {
                format!("关键字 {} · 直达", f.keyword)
            },
            icon: "external-link".into(),
            item_type: "web-quick".into(),
            keywords,
            score: 0,
            plugin_id: Some("web-launcher".into()),
        });
    }
}

/// 读取系统剪贴板文本
fn read_clipboard_text() -> String {
    Clipboard::new()
        .ok()
        .and_then(|mut c| c.get_text().ok())
        .unwrap_or_default()
        .trim()
        .to_string()
}

/// 用默认浏览器打开 URL
fn open_browser(url: &str) -> AppResult<()> {
    Command::new("open")
        .arg(url)
        .spawn()
        .map_err(|e| format!("打开浏览器失败: {e}"))?;
    Ok(())
}

/// 判断是否为网页快开「直接执行」命令（非管理页 open）
pub fn is_run_command(command: &str) -> bool {
    !command.is_empty() && command != "open" && command != "manage"
}

/// 执行快开：search 用 query/剪贴板填充 %s；link 直接打开
///
/// # 参数
/// - `feature_id`: 条目 id
/// - `query`: 可选关键字；为空则读剪贴板
pub fn run(feature_id: &str, query: Option<&str>) -> AppResult<String> {
    let features = get_features();
    let feat = features
        .iter()
        .find(|f| f.id == feature_id && f.enabled)
        .ok_or_else(|| format!("未找到快开项: {feature_id}"))?;

    let url = if feat.kind == "search" || feat.url.contains("%s") {
        let q = query
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(read_clipboard_text);
        if q.is_empty() {
            return Err("没有可用的搜索关键字（请先选中/复制文字）".into());
        }
        feat.url.replace("%s", &urlencoding::encode(&q))
    } else {
        feat.url.clone()
    };

    open_browser(&url)?;
    log::info!("[web-quick] 已打开: {} → {}", feat.name, url);
    Ok(url)
}
