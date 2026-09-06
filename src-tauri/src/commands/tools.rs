// @author ixxxxoooo
//! 内置工具相关 Tauri 命令

use crate::models::ToolResult;
use crate::services::tools_service;

/// 格式化 JSON
#[tauri::command]
pub fn format_json(input: String, indent: Option<usize>) -> ToolResult {
    tools_service::format_json(&input, indent.unwrap_or(2))
}

/// 压缩 JSON
#[tauri::command]
pub fn minify_json(input: String) -> ToolResult {
    tools_service::minify_json(&input)
}

/// 时间戳转日期
#[tauri::command]
pub fn timestamp_to_date(timestamp: i64, format: Option<String>) -> ToolResult {
    tools_service::timestamp_to_date(timestamp, &format.unwrap_or_else(|| "%Y-%m-%d %H:%M:%S".to_string()))
}

/// 日期转时间戳
#[tauri::command]
pub fn date_to_timestamp(date_str: String) -> ToolResult {
    tools_service::date_to_timestamp(&date_str)
}

/// 获取当前时间戳
#[tauri::command]
pub fn get_current_timestamp() -> ToolResult {
    tools_service::get_current_timestamp()
}

/// 计算数学表达式
#[tauri::command]
pub fn calculate(expression: String) -> ToolResult {
    tools_service::calculate(&expression)
}

/// Base64 编码
#[tauri::command]
pub fn base64_encode(input: String) -> ToolResult {
    tools_service::base64_encode(&input)
}

/// Base64 解码
#[tauri::command]
pub fn base64_decode(input: String) -> ToolResult {
    tools_service::base64_decode(&input)
}

/// 计算 Hash 值
#[tauri::command]
pub fn compute_hash(input: String, algorithm: String) -> ToolResult {
    tools_service::compute_hash(&input, &algorithm)
}

/// 翻译文本
#[tauri::command]
pub async fn translate_text(text: String, from: String, to: String) -> Result<String, String> {
    tools_service::translate_text(&text, &from, &to).await
}
