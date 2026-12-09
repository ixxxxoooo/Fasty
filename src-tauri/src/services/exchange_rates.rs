// @author ixxxxoooo
//! 汇率获取与缓存（免费无 Key 接口，失败回退静态估算）
//!
//! 基准均为 USD（1 USD = rate[code] 个该货币）；缓存 12 小时。

use crate::error::AppResult;
use std::collections::HashMap;
use std::sync::{OnceLock, RwLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use crate::services::unit_convert;

/// 汇率缓存有效期
const CACHE_TTL: Duration = Duration::from_secs(12 * 60 * 60);
/// 免费汇率接口（USD 基准）
const ENDPOINT: &str = "https://open.er-api.com/v6/latest/USD";
/// 网络超时
const TIMEOUT: Duration = Duration::from_secs(8);

struct CacheEntry {
    at: Instant,
    /// 抓取时间（Unix 秒）
    updated_at: u64,
    rates: HashMap<String, f64>,
}

fn cache() -> &'static RwLock<Option<CacheEntry>> {
    static CACHE: OnceLock<RwLock<Option<CacheEntry>>> = OnceLock::new();
    CACHE.get_or_init(|| RwLock::new(None))
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// 同步读取汇率：命中缓存则返回，否则返回静态估算（不联网）
pub fn cached_or_static() -> HashMap<String, f64> {
    if let Ok(guard) = cache().read() {
        if let Some(entry) = guard.as_ref() {
            return entry.rates.clone();
        }
    }
    unit_convert::static_rates()
}

/// 汇率元信息：(是否实时, 更新时间 Unix 秒)
pub fn meta() -> (bool, Option<u64>) {
    match cache().read() {
        Ok(guard) => match guard.as_ref() {
            Some(entry) => (true, Some(entry.updated_at)),
            None => (false, None),
        },
        Err(_) => (false, None),
    }
}

/// 确保汇率可用：缓存过期时联网刷新，失败回退静态估算
pub async fn ensure() -> HashMap<String, f64> {
    if let Ok(guard) = cache().read() {
        if let Some(entry) = guard.as_ref() {
            if entry.at.elapsed() < CACHE_TTL {
                return entry.rates.clone();
            }
        }
    }

    match fetch().await {
        Ok(rates) => {
            if let Ok(mut guard) = cache().write() {
                *guard = Some(CacheEntry {
                    at: Instant::now(),
                    updated_at: now_unix(),
                    rates: rates.clone(),
                });
            }
            rates
        }
        Err(e) => {
            log::warn!("[exchange_rates] 实时汇率获取失败，回退静态估算: {e}");
            cached_or_static()
        }
    }
}

/// 联网拉取一次 USD 基准汇率
async fn fetch() -> AppResult<HashMap<String, f64>> {
    let resp = reqwest::Client::new()
        .get(ENDPOINT)
        .timeout(TIMEOUT)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status()).into());
    }

    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let obj = json
        .get("rates")
        .and_then(|v| v.as_object())
        .ok_or_else(|| "响应缺少 rates 字段".to_string())?;

    let mut rates = HashMap::new();
    for (code, value) in obj {
        if let Some(n) = value.as_f64() {
            rates.insert(code.clone(), n);
        }
    }

    if rates.is_empty() {
        return Err("汇率为空".into());
    }
    Ok(rates)
}
