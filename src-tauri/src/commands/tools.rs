// @author ixxxxoooo
//! 内置工具相关 Tauri 命令

use crate::models::ToolResult;
use crate::services::tools_service;

/// 格式化 JSON
#[tauri::command]
pub async fn format_json(input: String, indent: Option<usize>) -> ToolResult {
    let indent = indent.unwrap_or(2);
    tokio::task::spawn_blocking(move || tools_service::format_json(&input, indent))
        .await
        .unwrap_or_else(|e| ToolResult::err(format!("线程异常: {e}")))
}

/// 压缩 JSON
#[tauri::command]
pub async fn minify_json(input: String) -> ToolResult {
    tokio::task::spawn_blocking(move || tools_service::minify_json(&input))
        .await
        .unwrap_or_else(|e| ToolResult::err(format!("线程异常: {e}")))
}

/// 时间戳转日期
#[tauri::command]
pub async fn timestamp_to_date(timestamp: i64, format: Option<String>) -> ToolResult {
    let format = format.unwrap_or_else(|| "%Y-%m-%d %H:%M:%S".to_string());
    tokio::task::spawn_blocking(move || tools_service::timestamp_to_date(timestamp, &format))
        .await
        .unwrap_or_else(|e| ToolResult::err(format!("线程异常: {e}")))
}

/// 日期转时间戳
#[tauri::command]
pub async fn date_to_timestamp(date_str: String) -> ToolResult {
    tokio::task::spawn_blocking(move || tools_service::date_to_timestamp(&date_str))
        .await
        .unwrap_or_else(|e| ToolResult::err(format!("线程异常: {e}")))
}

/// 获取当前时间戳
#[tauri::command]
pub async fn get_current_timestamp() -> ToolResult {
    tokio::task::spawn_blocking(tools_service::get_current_timestamp)
        .await
        .unwrap_or_else(|e| ToolResult::err(format!("线程异常: {e}")))
}

/// 计算数学表达式
#[tauri::command]
pub async fn calculate(expression: String) -> ToolResult {
    tokio::task::spawn_blocking(move || tools_service::calculate(&expression))
        .await
        .unwrap_or_else(|e| ToolResult::err(format!("线程异常: {e}")))
}

/// Base64 编码
#[tauri::command]
pub async fn base64_encode(input: String) -> ToolResult {
    tokio::task::spawn_blocking(move || tools_service::base64_encode(&input))
        .await
        .unwrap_or_else(|e| ToolResult::err(format!("线程异常: {e}")))
}

/// Base64 解码
#[tauri::command]
pub async fn base64_decode(input: String) -> ToolResult {
    tokio::task::spawn_blocking(move || tools_service::base64_decode(&input))
        .await
        .unwrap_or_else(|e| ToolResult::err(format!("线程异常: {e}")))
}

/// 计算 Hash 值
#[tauri::command]
pub async fn compute_hash(input: String, algorithm: String) -> ToolResult {
    tokio::task::spawn_blocking(move || tools_service::compute_hash(&input, &algorithm))
        .await
        .unwrap_or_else(|e| ToolResult::err(format!("线程异常: {e}")))
}

/// 翻译文本
#[tauri::command]
pub async fn translate_text(text: String, from: String, to: String) -> Result<String, String> {
    tools_service::translate_text(&text, &from, &to).await
}

/// 单词查询定义结果
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug, PartialEq)]
pub struct WordDefinitionResult {
    pub word: String,
    pub phonetic: String,
    pub definition: String,
}

/// 快速查词（离线优先，极高响应速度）
#[tauri::command]
pub async fn dict_lookup(word: String) -> Result<Option<WordDefinitionResult>, String> {
    if let Some(entry) = tokio::task::spawn_blocking(move || crate::services::dictionary::lookup(&word))
        .await.map_err(|e| format!("Dictionary task failed: {e}"))? {
        return Ok(Some(WordDefinitionResult {
            word: entry.word,
            phonetic: entry.phonetic,
            definition: entry.definition,
        }));
    }
    Ok(None)
}

/// 单词多维模糊/中文反向搜索（离线优先，极高响应速度）
#[tauri::command]
pub async fn dict_search(
    query: String,
    limit: Option<usize>,
) -> Result<Vec<WordDefinitionResult>, String> {
    let max_count = limit.unwrap_or(20).clamp(1, 100);
    let list = tokio::task::spawn_blocking(move || crate::services::dictionary::search(&query, max_count))
        .await.map_err(|e| format!("Dictionary task failed: {e}"))?;
    let results = list
        .into_iter()
        .map(|entry| WordDefinitionResult {
            word: entry.word,
            phonetic: entry.phonetic,
            definition: entry.definition,
        })
        .collect();
    Ok(results)
}

