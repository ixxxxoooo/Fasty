// @author ixxxxoooo
//! AI 命令 — 对外暴露 ai_chat / ai_chat_stream / ai_get_models / ai_get_config / ai_abort

use crate::error::AppResult;
use crate::services::ai_service::{AiMessage, AiModel, AiStreamEvent, AiTool};
use crate::services::permission_guard::require_permission;
use log::info;

/// 非流式 AI 对话
///
/// @param plugin_id 调用方插件 ID（用于权限校验）
/// @param messages 对话消息列表
/// @param model 指定模型（可选，不传用默认）
/// @param tools 工具定义列表（可选，用于 Function Calling）
/// @param max_tokens 最大 token 数（可选）
/// @param temperature 温度参数（可选）
/// @returns AI 响应消息
#[tauri::command]
pub async fn ai_chat(
    plugin_id: Option<String>,
    messages: Vec<AiMessage>,
    model: Option<String>,
    tools: Option<Vec<AiTool>>,
    max_tokens: Option<u32>,
    temperature: Option<f64>,
) -> AppResult<AiMessage> {
    require_permission(plugin_id.as_deref(), "ai")?;
    info!(
        "[ai_chat] plugin={:?}, messages={}",
        plugin_id,
        messages.len()
    );

    crate::services::ai_service::chat(
        &messages,
        model.as_deref(),
        tools.as_deref(),
        max_tokens,
        temperature,
    )
    .await
}

/// 流式 AI 对话 — 通过 Tauri Channel 推送增量事件
///
/// @param plugin_id 调用方插件 ID
/// @param messages 对话消息列表
/// @param model 指定模型（可选）
/// @param tools 工具定义列表（可选）
/// @param max_tokens 最大 token 数（可选）
/// @param temperature 温度参数（可选）
/// @param on_event Tauri Channel，前端通过回调接收流式事件
/// @returns 请求 ID（可用于 abort）
#[tauri::command]
pub async fn ai_chat_stream(
    plugin_id: Option<String>,
    messages: Vec<AiMessage>,
    model: Option<String>,
    tools: Option<Vec<AiTool>>,
    max_tokens: Option<u32>,
    temperature: Option<f64>,
    on_event: tauri::ipc::Channel<AiStreamEvent>,
) -> AppResult<String> {
    require_permission(plugin_id.as_deref(), "ai")?;
    info!(
        "[ai_chat_stream] plugin={:?}, messages={}",
        plugin_id,
        messages.len()
    );

    crate::services::ai_service::chat_stream(
        &messages,
        model.as_deref(),
        tools.as_deref(),
        max_tokens,
        temperature,
        &on_event,
    )
    .await
}

/// 获取可用模型列表
///
/// @param plugin_id 调用方插件 ID
/// @returns 模型信息列表
#[tauri::command]
pub async fn ai_get_models(plugin_id: Option<String>) -> AppResult<Vec<AiModel>> {
    require_permission(plugin_id.as_deref(), "ai")?;
    info!("[ai_get_models] plugin={:?}", plugin_id);

    crate::services::ai_service::get_models().await
}

/// 获取 AI 配置（脱敏）
///
/// @returns AI 配置信息（API Key 已脱敏）
#[tauri::command]
pub async fn ai_get_config() -> AppResult<serde_json::Value> {
    Ok(crate::services::ai_service::get_ai_config_safe())
}

/// 中止进行中的 AI 请求
///
/// @param plugin_id 调用方插件 ID
/// @param request_id 要中止的请求 ID
#[tauri::command]
pub async fn ai_abort(plugin_id: Option<String>, request_id: String) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "ai")?;
    info!(
        "[ai_abort] plugin={:?}, request_id={}",
        plugin_id, request_id
    );

    crate::services::ai_service::abort_request(&request_id)
}

/// AI 绘画（图像生成）
///
/// @param plugin_id 调用方插件 ID（用于权限校验）
/// @param prompt 图片描述文本
/// @param size 图片尺寸（如 "1024x1024"，可选）
/// @returns 生成结果：{ path, prompt, size }
#[tauri::command]
pub async fn ai_image_generate(
    plugin_id: Option<String>,
    prompt: String,
    size: Option<String>,
) -> AppResult<serde_json::Value> {
    require_permission(plugin_id.as_deref(), "ai")?;
    info!(
        "[ai_image_generate] plugin={:?}, size={:?}",
        plugin_id, size
    );

    crate::services::ai_service::generate_image(prompt, size).await
}
