// @author ixxxxoooo
//! appcast.json 解析、拉取与版本比较
//!
//! 发布脚本（`scripts/publish.sh`）把 `appcast.json` 与 DMG 一起上传到 GitHub Release，
//! 应用读取 `releases/latest/download/appcast.json` 判断是否有新版本。

use serde::Deserialize;
use std::time::Duration;

use crate::error::{AppError, AppResult};

/// 把 reqwest 错误连同底层原因链拼成一句话（顶层文案常只有 "error sending request"）
pub fn describe_http_error(e: &reqwest::Error) -> String {
    let mut msg = e.to_string();
    let mut source = std::error::Error::source(e);
    while let Some(cause) = source {
        msg.push_str(&format!(": {cause}"));
        source = cause.source();
    }
    msg
}

/// 默认 appcast 地址（GitHub 最新 Release 的固定下载入口）
pub const APPCAST_URL: &str =
    "https://github.com/ixxxxoooo/Fasty/releases/latest/download/appcast.json";
/// 调试用：用环境变量覆盖 appcast 地址（本地联调 / 验收更新流程）
const APPCAST_URL_ENV: &str = "FASTY_APPCAST_URL";
/// 拉取 appcast 的超时（仅限制「查询发布信息」，不含下载安装包）
const APPCAST_TIMEOUT: Duration = Duration::from_secs(20);

/// appcast 中描述一个版本的条目
#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct Appcast {
    /// 版本号（如 `0.3.0`）
    pub version: String,
    /// 安装包（DMG / zip）下载地址
    pub url: String,
    /// 安装包 sha256（小写十六进制）；为空则跳过校验
    #[serde(default)]
    pub sha256: String,
    /// 更新说明（分号分隔的要点）
    #[serde(default)]
    pub notes: String,
}

/// 当前生效的 appcast 地址
///
/// 环境变量覆盖仅接受本机回环地址，避免被外部环境变量把更新源指向任意站点。
pub fn appcast_url() -> String {
    std::env::var(APPCAST_URL_ENV)
        .ok()
        .filter(|u| is_loopback_url(u))
        .unwrap_or_else(|| APPCAST_URL.to_string())
}

/// 是否为本机回环 http 地址
fn is_loopback_url(url: &str) -> bool {
    let url = url.trim();
    url.starts_with("http://127.0.0.1:") || url.starts_with("http://localhost:")
}

/// 解析 appcast 内容；缺少版本或下载地址视为无可用条目
///
/// @param raw appcast.json 文本
/// @return 有效条目；内容合法但无条目时为 `None`
pub fn parse_appcast(raw: &str) -> AppResult<Option<Appcast>> {
    let entry: Appcast = serde_json::from_str(raw)?;
    if entry.version.trim().is_empty() || entry.url.trim().is_empty() {
        return Ok(None);
    }
    Ok(Some(entry))
}

/// 拉取并解析 appcast
///
/// @param url appcast 地址
pub async fn fetch_appcast(url: &str) -> AppResult<Option<Appcast>> {
    let client = reqwest::Client::builder()
        .timeout(APPCAST_TIMEOUT)
        .build()
        .map_err(|e| AppError::Internal(format!("创建 HTTP 客户端失败: {e}")))?;
    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("请求 appcast 失败: {}", describe_http_error(&e))))?;
    if !resp.status().is_success() {
        return Err(AppError::Internal(format!("appcast HTTP {}", resp.status().as_u16())));
    }
    let body = resp
        .text()
        .await
        .map_err(|e| AppError::Internal(format!("读取 appcast 失败: {e}")))?;
    parse_appcast(&body)
}

/// 把版本号解析为数字段（忽略 `v` 前缀与 `-beta` 等后缀），不合法的段按 0 处理
fn version_parts(v: &str) -> Vec<u64> {
    let core = v.trim().trim_start_matches('v');
    let core = core.split(['-', '+']).next().unwrap_or(core);
    core.split('.').map(|seg| seg.parse::<u64>().unwrap_or(0)).collect()
}

/// 候选版本是否严格新于当前版本（按数字段逐段比较，缺省段视为 0）
pub fn is_newer(candidate: &str, current: &str) -> bool {
    let (a, b) = (version_parts(candidate), version_parts(current));
    let len = a.len().max(b.len());
    for i in 0..len {
        let (x, y) = (a.get(i).copied().unwrap_or(0), b.get(i).copied().unwrap_or(0));
        if x != y {
            return x > y;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_entry() {
        let raw = r#"{"version":"0.3.0","url":"https://x/a.dmg","sha256":"ab","notes":"n"}"#;
        let e = parse_appcast(raw).unwrap().unwrap();
        assert_eq!(e.version, "0.3.0");
        assert_eq!(e.sha256, "ab");
    }

    #[test]
    fn missing_optional_fields_default_to_empty() {
        let e = parse_appcast(r#"{"version":"1.0.0","url":"u"}"#).unwrap().unwrap();
        assert!(e.sha256.is_empty() && e.notes.is_empty());
    }

    #[test]
    fn empty_version_or_url_is_none() {
        assert!(parse_appcast(r#"{"version":"","url":"u"}"#).unwrap().is_none());
        assert!(parse_appcast(r#"{"version":"1.0.0","url":" "}"#).unwrap().is_none());
    }

    #[test]
    fn only_loopback_override_is_accepted() {
        assert!(is_loopback_url("http://127.0.0.1:8000/appcast.json"));
        assert!(is_loopback_url("http://localhost:9/a.json"));
        assert!(!is_loopback_url("https://evil.example.com/appcast.json"));
        assert!(!is_loopback_url("http://127.0.0.1.evil.com/a.json"));
    }

    #[test]
    fn invalid_json_is_error() {
        assert!(parse_appcast("not json").is_err());
    }

    #[test]
    fn compares_versions_numerically() {
        assert!(is_newer("0.10.0", "0.9.9"));
        assert!(is_newer("1.0.0", "0.99.99"));
        assert!(is_newer("v0.2.1", "0.2.0"));
        assert!(!is_newer("0.2.0", "0.2.0"));
        assert!(!is_newer("0.1.9", "0.2.0"));
    }

    #[test]
    fn missing_segments_count_as_zero_and_suffix_ignored() {
        assert!(!is_newer("0.2", "0.2.0"));
        assert!(is_newer("0.2.1", "0.2"));
        assert!(!is_newer("0.2.0-beta", "0.2.0"));
    }
}
