// @author ixxxxoooo
//! 测速 API — 流式下载/上传测带宽（业界标准做法）
//!
//! 与 `http_request` 一次性把整个响应体读入内存并经 IPC 回传不同，
//! 测速需要「边下载边丢弃边计时」，避免大体积数据经 IPC 序列化传输导致卡死/超时。
//! 参考 LibreSpeed / speedtest.net / Cloudflare speed test 的原理：
//! 持续传输固定时长，实时计算吞吐量。

use crate::error::AppResult;
use crate::services::permission_guard::require_permission;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::time::Instant;
use tauri::Emitter;

/// 测速结果
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SpeedTestResult {
    /// 平均带宽 Mbps
    pub mbps: f64,
    /// 传输字节数
    pub bytes: u64,
    /// 耗时（秒）
    pub duration_secs: f64,
}

/// 测速进度事件（实时推送，供前端速度表实时刷新）
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SpeedTestProgress {
    #[serde(rename = "pluginId")]
    pub plugin_id: Option<String>,
    /// 阶段：download / upload
    pub phase: String,
    /// 实时带宽 Mbps
    pub mbps: f64,
    /// 已传输字节数
    pub bytes: u64,
    /// 已耗时（毫秒）
    pub elapsed_ms: u64,
}

/// 进度事件推送间隔（毫秒）
const REPORT_INTERVAL_MS: u64 = 250;

/// 计算 Mbps
fn to_mbps(bytes: u64, secs: f64) -> f64 {
    if secs <= 0.0 {
        0.0
    } else {
        (bytes as f64 * 8.0) / secs / 1_000_000.0
    }
}

/// 推送一次实时进度事件
fn report_progress(
    app: &tauri::AppHandle,
    plugin_id: Option<&str>,
    phase: &str,
    bytes: u64,
    secs: f64,
) {
    let _ = app.emit(
        "speed-test-progress",
        SpeedTestProgress {
            plugin_id: plugin_id.map(str::to_owned),
            phase: phase.into(),
            mbps: to_mbps(bytes, secs),
            bytes,
            elapsed_ms: (secs * 1000.0) as u64,
        },
    );
}

/// 流式下载测速（循环重连直到达到目标时长，数据边收边丢）
///
/// # 参数
/// - `url`: 下载测速 URL
/// - `duration_ms`: 测速时长（毫秒），默认 5000
/// - `plugin_id`: 调用方插件 ID
#[tauri::command]
pub async fn speed_test_download(
    app: tauri::AppHandle,
    url: String,
    duration_ms: Option<u64>,
    plugin_id: Option<String>,
) -> AppResult<SpeedTestResult> {
    require_permission(plugin_id.as_deref(), "network")?;

    let duration = duration_ms.unwrap_or(5_000).max(1_000);
    let client = reqwest::Client::new();
    let start = Instant::now();
    let mut total: u64 = 0;
    let mut last_report = Instant::now();

    // 小文件 URL（如 CDN 文件）会在流结束后重连，直到累计达到目标时长
    while (start.elapsed().as_millis() as u64) < duration {
        let cache_buster = format!(
            "{}{}{}",
            url,
            if url.contains('?') { '&' } else { '?' },
            format!("_t={}", start.elapsed().as_millis() as u64)
        );
        let resp = client
            .get(&cache_buster)
            .timeout(std::time::Duration::from_millis(duration + 10_000))
            .send()
            .await
            .map_err(|e| format!("下载请求失败: {e}"))?;

        let mut stream = resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|e| format!("下载流错误: {e}"))?;
            total += chunk.len() as u64;
            let elapsed = start.elapsed();
            if elapsed.as_millis() as u64 >= duration {
                break;
            }
            if last_report.elapsed().as_millis() as u64 >= REPORT_INTERVAL_MS {
                report_progress(
                    &app,
                    plugin_id.as_deref(),
                    "download",
                    total,
                    elapsed.as_secs_f64(),
                );
                last_report = Instant::now();
            }
        }
    }

    let secs = start.elapsed().as_secs_f64();
    report_progress(&app, plugin_id.as_deref(), "download", total, secs);

    Ok(SpeedTestResult {
        mbps: to_mbps(total, secs),
        bytes: total,
        duration_secs: secs,
    })
}

/// 流式上传测速（循环发送固定分块，边发边计时）
///
/// # 参数
/// - `url`: 上传测速 URL
/// - `duration_ms`: 测速时长（毫秒），默认 5000
/// - `plugin_id`: 调用方插件 ID
#[tauri::command]
pub async fn speed_test_upload(
    app: tauri::AppHandle,
    url: String,
    duration_ms: Option<u64>,
    plugin_id: Option<String>,
) -> AppResult<SpeedTestResult> {
    require_permission(plugin_id.as_deref(), "network")?;

    let duration = duration_ms.unwrap_or(5_000).max(1_000);
    let client = reqwest::Client::new();
    // 复用一个固定分块，避免重复分配
    let chunk_size = 128 * 1024;
    let chunk = vec![b'x'; chunk_size];

    let start = Instant::now();
    let mut total: u64 = 0;
    let mut last_report = Instant::now();

    while (start.elapsed().as_millis() as u64) < duration {
        let resp = client
            .post(&url)
            .header("Content-Type", "application/octet-stream")
            .body(chunk.clone())
            .timeout(std::time::Duration::from_secs(30))
            .send()
            .await
            .map_err(|e| format!("上传请求失败: {e}"))?;
        // 等待响应完成，确保数据已发出
        if let Err(e) = resp.bytes().await {
            return Err(format!("上传响应读取失败: {e}").into());
        }
        total += chunk_size as u64;
        let elapsed = start.elapsed();
        if last_report.elapsed().as_millis() as u64 >= REPORT_INTERVAL_MS {
            report_progress(
                &app,
                plugin_id.as_deref(),
                "upload",
                total,
                elapsed.as_secs_f64(),
            );
            last_report = Instant::now();
        }
    }

    let secs = start.elapsed().as_secs_f64();
    report_progress(&app, plugin_id.as_deref(), "upload", total, secs);

    Ok(SpeedTestResult {
        mbps: to_mbps(total, secs),
        bytes: total,
        duration_secs: secs,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_to_mbps() {
        // 10MB / 1s = 80 Mbps
        assert!((to_mbps(10 * 1024 * 1024, 1.0) - 83.886).abs() < 0.1);
        // 0 秒 → 0
        assert_eq!(to_mbps(100, 0.0), 0.0);
    }
}
