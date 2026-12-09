// @author ixxxxoooo
//! AI 服务核心 — Provider 抽象、OpenAI 兼容请求构建、SSE 流解析
//!
//! 统一处理多个 AI Provider（OpenAI / Anthropic / DeepSeek / Ollama / 自定义），
//! 所有 Provider 走 OpenAI 兼容协议，通过 reqwest 发起流式/非流式请求。

use crate::error::AppResult;
use crate::services::settings_service;
use futures_util::StreamExt;
use log::{error, info, warn};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};

// ───────────────────────── 数据模型 ─────────────────────────

/// AI 消息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiMessage {
    pub role: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reasoning_content: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_calls: Option<Vec<AiToolCall>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_call_id: Option<String>,
}

/// AI 工具调用
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiToolCall {
    pub id: String,
    #[serde(rename = "type")]
    pub call_type: String,
    pub function: AiToolFunction,
}

/// 工具函数
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiToolFunction {
    pub name: String,
    pub arguments: String,
}

/// AI 工具定义
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiTool {
    #[serde(rename = "type")]
    pub tool_type: String,
    pub function: AiToolDef,
}

/// 工具函数定义
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiToolDef {
    pub name: String,
    pub description: String,
    pub parameters: serde_json::Value,
}

/// AI 模型信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiModel {
    pub id: String,
    pub name: String,
    pub provider: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

/// 流式事件类型
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type")]
pub enum AiStreamEvent {
    /// 增量文本
    #[serde(rename = "delta")]
    Delta {
        content: Option<String>,
        reasoning_content: Option<String>,
    },
    /// 工具调用
    #[serde(rename = "tool_call")]
    ToolCall { tool_call: AiToolCall },
    /// 完成
    #[serde(rename = "done")]
    Done {
        request_id: String,
        usage: Option<AiUsage>,
        #[serde(skip_serializing_if = "Option::is_none")]
        finish_reason: Option<String>,
    },
    /// 错误
    #[serde(rename = "error")]
    Error { error: String },
}

/// Token 用量
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiUsage {
    pub prompt_tokens: Option<u32>,
    pub completion_tokens: Option<u32>,
    pub total_tokens: Option<u32>,
}

/// AI 配置（从 settings 读取）
#[derive(Debug, Clone)]
pub struct AiConfig {
    pub enabled: bool,
    pub provider: String,
    pub api_key: String,
    pub base_url: String,
    pub model: String,
    pub max_tokens: u32,
    pub temperature: f64,
}

/// 活跃请求句柄（用于中止）
static ACTIVE_REQUESTS: OnceLock<Arc<Mutex<HashMap<String, tokio::sync::watch::Sender<bool>>>>> =
    OnceLock::new();

fn get_active_requests() -> &'static Arc<Mutex<HashMap<String, tokio::sync::watch::Sender<bool>>>> {
    ACTIVE_REQUESTS.get_or_init(|| Arc::new(Mutex::new(HashMap::new())))
}

// ───────────────────────── 配置管理 ─────────────────────────

/// 获取 Provider 的默认 Base URL
fn default_base_url(provider: &str) -> &'static str {
    match provider {
        "openai" => "https://api.openai.com/v1",
        "anthropic" => "https://api.anthropic.com/v1",
        "ollama" => "http://localhost:11434/v1",
        "deepseek" => "https://api.deepseek.com/v1",
        _ => "",
    }
}

/// 获取 Provider 的默认模型
fn default_model(provider: &str) -> &'static str {
    match provider {
        "openai" => "gpt-4o-mini",
        "anthropic" => "claude-sonnet-4-20250514",
        "ollama" => "llama3",
        "deepseek" => "deepseek-chat",
        _ => "gpt-4o-mini",
    }
}

/// 从 settings 加载 AI 配置
pub fn load_ai_config() -> AiConfig {
    let provider = settings_service::get_setting("ai_provider").unwrap_or_else(|| "openai".into());
    let user_url = settings_service::get_setting("ai_base_url").unwrap_or_default();
    let base_url = if user_url.is_empty() {
        default_base_url(&provider).to_string()
    } else {
        // 移除末尾斜杠
        user_url.trim_end_matches('/').to_string()
    };
    let user_model = settings_service::get_setting("ai_model").unwrap_or_default();
    let model = if user_model.is_empty() {
        default_model(&provider).to_string()
    } else {
        user_model
    };

    AiConfig {
        enabled: settings_service::get_setting("ai_enabled")
            .map(|v| v == "true")
            .unwrap_or(false),
        provider,
        api_key: settings_service::get_setting("ai_api_key").unwrap_or_default(),
        base_url,
        model,
        max_tokens: settings_service::get_setting("ai_max_tokens")
            .and_then(|v| v.parse().ok())
            .unwrap_or(8192),
        temperature: settings_service::get_setting("ai_temperature")
            .and_then(|v| v.parse().ok())
            .unwrap_or(0.7),
    }
}

/// 获取 AI 配置（脱敏，不返回完整 API Key）
pub fn get_ai_config_safe() -> serde_json::Value {
    let config = load_ai_config();
    let masked_key = if config.api_key.len() > 8 {
        format!(
            "{}...{}",
            &config.api_key[..4],
            &config.api_key[config.api_key.len() - 4..]
        )
    } else if !config.api_key.is_empty() {
        "****".to_string()
    } else {
        String::new()
    };

    serde_json::json!({
        "enabled": config.enabled,
        "provider": config.provider,
        "api_key_masked": masked_key,
        "has_api_key": !config.api_key.is_empty(),
        "base_url": config.base_url,
        "model": config.model,
        "max_tokens": config.max_tokens,
        "temperature": config.temperature,
    })
}

// ───────────────────────── 请求构建 ─────────────────────────

/// 构建 OpenAI 兼容的 chat completions 请求体
pub fn build_chat_request(
    config: &AiConfig,
    messages: &[AiMessage],
    model: Option<&str>,
    stream: bool,
    tools: Option<&[AiTool]>,
    max_tokens: Option<u32>,
    temperature: Option<f64>,
) -> serde_json::Value {
    let mut body = serde_json::json!({
        "model": model.unwrap_or(&config.model),
        "messages": messages,
        "stream": stream,
        "max_tokens": max_tokens.unwrap_or(config.max_tokens).min(32768),
        "temperature": temperature.unwrap_or(config.temperature),
    });

    if let Some(tools) = tools {
        if !tools.is_empty() {
            body["tools"] = serde_json::to_value(tools).unwrap_or_default();
        }
    }

    // 流式请求时添加 stream_options 以获取 usage
    if stream {
        body["stream_options"] = serde_json::json!({"include_usage": true});
    }

    body
}

/// 构建请求 headers
pub fn build_headers(config: &AiConfig) -> HashMap<String, String> {
    let mut headers = HashMap::new();
    headers.insert("Content-Type".into(), "application/json".into());

    if !config.api_key.is_empty() {
        // Anthropic 使用不同的 header
        if config.provider == "anthropic" {
            headers.insert("x-api-key".into(), config.api_key.clone());
            headers.insert("anthropic-version".into(), "2023-06-01".into());
        } else {
            headers.insert(
                "Authorization".into(),
                format!("Bearer {}", config.api_key),
            );
        }
    }

    headers
}

// ───────────────────────── 非流式调用 ─────────────────────────

/// 发起非流式 AI 对话
pub async fn chat(
    messages: &[AiMessage],
    model: Option<&str>,
    tools: Option<&[AiTool]>,
    max_tokens: Option<u32>,
    temperature: Option<f64>,
) -> AppResult<AiMessage> {
    let config = load_ai_config();
    if !config.enabled {
        return Err("AI 功能未启用，请在设置中开启".into());
    }
    if config.api_key.is_empty() && config.provider != "ollama" {
        return Err("未配置 AI API Key，请在设置中填写".into());
    }

    let body = build_chat_request(&config, messages, model, false, tools, max_tokens, temperature);
    let headers = build_headers(&config);
    let url = format!("{}/chat/completions", config.base_url);

    info!("AI 非流式请求: model={}, messages={}", 
        model.unwrap_or(&config.model), messages.len());

    let client = crate::commands::http::get_client();
    let mut req = client.post(&url);
    for (k, v) in &headers {
        req = req.header(k, v);
    }

    let response = req
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("AI 请求失败: {e}"))?;

    let status = response.status();
    let response_text = response
        .text()
        .await
        .map_err(|e| format!("读取 AI 响应失败: {e}"))?;

    if !status.is_success() {
        return Err(format!("AI 请求失败 ({}): {}", status, response_text).into());
    }

    // 解析 OpenAI 兼容响应
    let parsed: serde_json::Value =
        serde_json::from_str(&response_text).map_err(|e| format!("解析 AI 响应失败: {e}"))?;

    let choice = parsed["choices"]
        .get(0)
        .ok_or("AI 响应中没有 choices")?;
    let message = &choice["message"];

    let mut result = AiMessage {
        role: message["role"]
            .as_str()
            .unwrap_or("assistant")
            .to_string(),
        content: message["content"].as_str().map(|s| s.to_string()),
        reasoning_content: message["reasoning_content"]
            .as_str()
            .map(|s| s.to_string()),
        tool_calls: None,
        tool_call_id: None,
    };

    // 解析 tool_calls
    if let Some(tool_calls) = message["tool_calls"].as_array() {
        let calls: Vec<AiToolCall> = tool_calls
            .iter()
            .filter_map(|tc| serde_json::from_value(tc.clone()).ok())
            .collect();
        if !calls.is_empty() {
            result.tool_calls = Some(calls);
        }
    }

    Ok(result)
}

// ───────────────────────── 流式调用 ─────────────────────────

/// 发起流式 AI 对话，通过 Tauri Channel 推送事件
pub async fn chat_stream(
    messages: &[AiMessage],
    model: Option<&str>,
    tools: Option<&[AiTool]>,
    max_tokens: Option<u32>,
    temperature: Option<f64>,
    on_event: &tauri::ipc::Channel<AiStreamEvent>,
) -> AppResult<String> {
    let config = load_ai_config();
    if !config.enabled {
        return Err("AI 功能未启用，请在设置中开启".into());
    }
    if config.api_key.is_empty() && config.provider != "ollama" {
        return Err("未配置 AI API Key，请在设置中填写".into());
    }

    let request_id = uuid::Uuid::new_v4().to_string();
    let body = build_chat_request(&config, messages, model, true, tools, max_tokens, temperature);
    let headers = build_headers(&config);
    let url = format!("{}/chat/completions", config.base_url);

    info!(
        "AI 流式请求: id={}, model={}, messages={}",
        request_id,
        model.unwrap_or(&config.model),
        messages.len()
    );

    // 注册中止通道
    let (cancel_tx, mut cancel_rx) = tokio::sync::watch::channel(false);
    get_active_requests()
        .lock()
        .map_err(|e| e.to_string())?
        .insert(request_id.clone(), cancel_tx);

    let client = crate::commands::http::get_client();
    let mut req = client.post(&url);
    for (k, v) in &headers {
        req = req.header(k, v);
    }

    let response = req
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("AI 流式请求失败: {e}"))?;

    let status = response.status();
    if !status.is_success() {
        let error_text = response
            .text()
            .await
            .unwrap_or_else(|_| "未知错误".into());
        cleanup_request(&request_id);
        return Err(format!("AI 请求失败 ({}): {}", status, error_text).into());
    }

    // 逐行读取 SSE 流
    let mut stream = response.bytes_stream();
    let mut buffer = String::new();
    let mut usage: Option<AiUsage> = None;
    let mut finish_reason: Option<String> = None;
    // 累积 tool_calls（流式 tool call 是增量发送的）
    let mut tool_calls_acc: HashMap<u32, (String, String, String)> = HashMap::new();

    loop {
        tokio::select! {
            // 检查中止信号
            _ = cancel_rx.changed() => {
                if *cancel_rx.borrow() {
                    info!("AI 流式请求被中止: {}", request_id);
                    let _ = on_event.send(AiStreamEvent::Error {
                        error: "请求已中止".into(),
                    });
                    break;
                }
            }
            // 读取流数据
            chunk = stream.next() => {
                match chunk {
                    Some(Ok(bytes)) => {
                        buffer.push_str(&String::from_utf8_lossy(&bytes));
                        // 按行解析 SSE
                        while let Some(line_end) = buffer.find('\n') {
                            let line = buffer[..line_end].trim().to_string();
                            buffer = buffer[line_end + 1..].to_string();

                            if line.is_empty() || line.starts_with(':') {
                                continue;
                            }
                            if let Some(data) = line.strip_prefix("data: ") {
                                if data.trim() == "[DONE]" {
                                    // 发送累积的 tool_calls
                                    for (_, (id, name, args)) in &tool_calls_acc {
                                        let _ = on_event.send(AiStreamEvent::ToolCall {
                                            tool_call: AiToolCall {
                                                id: id.clone(),
                                                call_type: "function".into(),
                                                function: AiToolFunction {
                                                    name: name.clone(),
                                                    arguments: args.clone(),
                                                },
                                            },
                                        });
                                    }
                                    continue;
                                }
                                if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(data) {
                                    // 提取 usage（最后一个 chunk 携带）
                                    if let Some(u) = parsed.get("usage") {
                                        usage = serde_json::from_value(u.clone()).ok();
                                    }
                                    // 解析 delta 与 finish_reason
                                    if let Some(choice) = parsed["choices"].get(0) {
                                        if let Some(fr) = choice["finish_reason"].as_str() {
                                            finish_reason = Some(fr.to_string());
                                        }
                                        let delta = &choice["delta"];
                                        // 文本内容与思考过程（兼容 reasoning_content 与 reasoning）
                                        let content = delta["content"].as_str().map(|s| s.to_string());
                                        let reasoning = delta["reasoning_content"]
                                            .as_str()
                                            .or_else(|| delta["reasoning"].as_str())
                                            .map(|s| s.to_string());
                                        if content.is_some() || reasoning.is_some() {
                                            let _ = on_event.send(AiStreamEvent::Delta {
                                                content,
                                                reasoning_content: reasoning,
                                            });
                                        }
                                        // 累积 tool_calls
                                        if let Some(tcs) = delta["tool_calls"].as_array() {
                                            for tc in tcs {
                                                let idx = tc["index"].as_u64().unwrap_or(0) as u32;
                                                let entry = tool_calls_acc.entry(idx).or_insert_with(|| {
                                                    (
                                                        tc["id"].as_str().unwrap_or("").to_string(),
                                                        String::new(),
                                                        String::new(),
                                                    )
                                                });
                                                if let Some(id) = tc["id"].as_str() {
                                                    if !id.is_empty() {
                                                        entry.0 = id.to_string();
                                                    }
                                                }
                                                if let Some(name) = tc["function"]["name"].as_str() {
                                                    entry.1.push_str(name);
                                                }
                                                if let Some(args) = tc["function"]["arguments"].as_str() {
                                                    entry.2.push_str(args);
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    Some(Err(e)) => {
                        error!("AI 流式读取错误: {e}");
                        let _ = on_event.send(AiStreamEvent::Error {
                            error: format!("流读取错误: {e}"),
                        });
                        break;
                    }
                    None => {
                        // 流结束
                        break;
                    }
                }
            }
        }
    }

    // 发送完成事件
    let _ = on_event.send(AiStreamEvent::Done {
        request_id: request_id.clone(),
        usage,
        finish_reason,
    });

    cleanup_request(&request_id);
    info!("AI 流式请求完成: {}", request_id);
    Ok(request_id)
}

/// 中止指定请求
pub fn abort_request(request_id: &str) -> AppResult<()> {
    let requests = get_active_requests();
    let mut map = requests.lock().map_err(|e| e.to_string())?;
    if let Some(tx) = map.remove(request_id) {
        let _ = tx.send(true);
        info!("已中止 AI 请求: {}", request_id);
        Ok(())
    } else {
        Err(format!("未找到活跃请求: {}", request_id).into())
    }
}

/// 清理请求句柄
fn cleanup_request(request_id: &str) {
    if let Ok(mut map) = get_active_requests().lock() {
        map.remove(request_id);
    }
}

// ───────────────────────── 模型列表 ─────────────────────────

/// 获取可用模型列表
pub async fn get_models() -> AppResult<Vec<AiModel>> {
    let config = load_ai_config();
    if !config.enabled {
        return Err("AI 功能未启用".into());
    }

    // 尝试从 Provider API 获取模型列表
    let url = format!("{}/models", config.base_url);
    let headers = build_headers(&config);
    let client = crate::commands::http::get_client();

    let mut req = client.get(&url);
    for (k, v) in &headers {
        req = req.header(k, v);
    }

    match req.send().await {
        Ok(response) if response.status().is_success() => {
            let text = response
                .text()
                .await
                .map_err(|e| format!("读取模型列表失败: {e}"))?;
            let parsed: serde_json::Value =
                serde_json::from_str(&text).map_err(|e| format!("解析模型列表失败: {e}"))?;

            let models = parsed["data"]
                .as_array()
                .map(|arr| {
                    arr.iter()
                        .map(|m| AiModel {
                            id: m["id"].as_str().unwrap_or("").to_string(),
                            name: m["id"].as_str().unwrap_or("").to_string(),
                            provider: config.provider.clone(),
                            description: m["description"].as_str().map(|s| s.to_string()),
                        })
                        .collect()
                })
                .unwrap_or_default();

            Ok(models)
        }
        Ok(response) => {
            warn!(
                "获取模型列表失败 ({}), 返回内置列表",
                response.status()
            );
            Ok(builtin_models(&config.provider))
        }
        Err(e) => {
            warn!("获取模型列表网络错误: {e}, 返回内置列表");
            Ok(builtin_models(&config.provider))
        }
    }
}

/// 内置模型列表（API 不可用时的 fallback）
fn builtin_models(provider: &str) -> Vec<AiModel> {
    let models: Vec<(&str, &str)> = match provider {
        "openai" => vec![
            ("gpt-4o", "GPT-4o"),
            ("gpt-4o-mini", "GPT-4o Mini"),
            ("gpt-4-turbo", "GPT-4 Turbo"),
            ("o1", "O1"),
            ("o1-mini", "O1 Mini"),
        ],
        "anthropic" => vec![
            ("claude-sonnet-4-20250514", "Claude Sonnet 4"),
            ("claude-3-5-haiku-20241022", "Claude 3.5 Haiku"),
            ("claude-3-5-sonnet-20241022", "Claude 3.5 Sonnet"),
        ],
        "deepseek" => vec![
            ("deepseek-chat", "DeepSeek V3"),
            ("deepseek-reasoner", "DeepSeek R1"),
        ],
        "ollama" => vec![
            ("llama3", "Llama 3"),
            ("mistral", "Mistral"),
            ("qwen2", "Qwen 2"),
        ],
        _ => vec![],
    };

    models
        .into_iter()
        .map(|(id, name)| AiModel {
            id: id.to_string(),
            name: name.to_string(),
            provider: provider.to_string(),
            description: None,
        })
        .collect()
}

// ───────────────────────── AI 绘画（图像生成） ─────────────────────────

/// AI 绘画（图像生成）— 调用 OpenAI 兼容的 /images/generations 接口
///
/// 生成结果会保存为 PNG 文件到应用数据目录 ai-images/ 下，返回本地路径供前端展示。
///
/// # 参数
/// - `app`: Tauri AppHandle（用于获取应用数据目录保存图片）
/// - `prompt`: 图片描述文本
/// - `size`: 图片尺寸（如 "1024x1024"），缺省 1024x1024
///
/// # 返回值
/// JSON: `{ path, prompt, size }`
pub async fn generate_image(
    prompt: String,
    size: Option<String>,
) -> AppResult<serde_json::Value> {
    let config = load_ai_config();
    if !config.enabled {
        return Err("AI 功能未启用，请在设置中开启".into());
    }
    if config.api_key.is_empty() && config.provider != "ollama" {
        return Err("未配置 AI API Key，请在设置中填写".into());
    }

    // 图像生成模型：优先取 ai_image_model 设置，缺省按 Provider 推断
    let image_model = settings_service::get_setting("ai_image_model")
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if config.provider == "openai" {
                "dall-e-3".to_string()
            } else {
                config.model.clone()
            }
        });

    let final_size = size.unwrap_or_else(|| "1024x1024".to_string());
    let body = serde_json::json!({
        "model": image_model,
        "prompt": prompt,
        "n": 1,
        "size": final_size,
    });
    let headers = build_headers(&config);
    let url = format!("{}/images/generations", config.base_url);

    info!("AI 绘画请求: model={}, size={}", image_model, final_size);

    let client = crate::commands::http::get_client();
    let mut req = client.post(&url);
    for (k, v) in &headers {
        req = req.header(k, v);
    }

    let response = req
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("AI 绘画请求失败: {e}"))?;

    let status = response.status();
    let response_text = response
        .text()
        .await
        .map_err(|e| format!("读取 AI 绘画响应失败: {e}"))?;

    if !status.is_success() {
        return Err(format!("AI 绘画请求失败 ({}): {}", status, response_text).into());
    }

    let parsed: serde_json::Value =
        serde_json::from_str(&response_text).map_err(|e| format!("解析 AI 绘画响应失败: {e}"))?;
    let data = parsed["data"]
        .get(0)
        .ok_or("AI 绘画响应中没有 data")?;

    // 保存图片到 ~/.fasty/ai-images/（与截图 ~/.fasty/screenshots 同一规范）
    let dir = dirs::home_dir()
        .ok_or("无法获取用户主目录")?
        .join(".fasty/ai-images");
    std::fs::create_dir_all(&dir).map_err(|e| format!("创建图片目录失败: {e}"))?;
    let file_path = dir.join(format!("{}.png", uuid::Uuid::new_v4()));

    // 优先 base64 数据，其次下载 URL
    if let Some(b64) = data["b64_json"].as_str() {
        use base64::Engine;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(b64)
            .map_err(|e| format!("解码图片数据失败: {e}"))?;
        std::fs::write(&file_path, &bytes).map_err(|e| format!("保存图片失败: {e}"))?;
    } else if let Some(url) = data["url"].as_str() {
        let bytes = client
            .get(url)
            .send()
            .await
            .map_err(|e| format!("下载图片失败: {e}"))?
            .bytes()
            .await
            .map_err(|e| format!("读取图片失败: {e}"))?;
        std::fs::write(&file_path, &bytes).map_err(|e| format!("保存图片失败: {e}"))?;
    } else {
        return Err("AI 绘画响应中没有图片数据".into());
    }

    info!("AI 绘画完成: {}", file_path.to_string_lossy());

    Ok(serde_json::json!({
        "path": file_path.to_string_lossy().to_string(),
        "prompt": prompt,
        "size": final_size,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dummy_config() -> AiConfig {
        AiConfig {
            enabled: true,
            provider: "deepseek".into(),
            api_key: "sk-test".into(),
            base_url: "https://api.deepseek.com/v1".into(),
            model: "deepseek-v4-flash".into(),
            max_tokens: 8192,
            temperature: 0.7,
        }
    }

    #[test]
    fn test_build_chat_request_default_max_tokens() {
        let config = dummy_config();
        let messages = vec![AiMessage {
            role: "user".into(),
            content: Some("test".into()),
            reasoning_content: None,
            tool_calls: None,
            tool_call_id: None,
        }];

        let req = build_chat_request(&config, &messages, None, true, None, None, None);
        assert_eq!(req["model"], "deepseek-v4-flash");
        assert_eq!(req["max_tokens"], 8192);
        assert_eq!(req["stream"], true);
    }

    #[test]
    fn test_build_chat_request_override_max_tokens() {
        let config = dummy_config();
        let messages = vec![];
        let req = build_chat_request(&config, &messages, Some("custom-model"), false, None, Some(4096), Some(0.2));
        assert_eq!(req["model"], "custom-model");
        assert_eq!(req["max_tokens"], 4096);
        assert_eq!(req["temperature"], 0.2);
        assert_eq!(req["stream"], false);
    }

    #[test]
    fn test_done_event_serialization_with_finish_reason() {
        let event = AiStreamEvent::Done {
            request_id: "req-123".into(),
            usage: None,
            finish_reason: Some("length".into()),
        };
        let json = serde_json::to_string(&event).unwrap();
        assert!(json.contains("\"finish_reason\":\"length\""));
        assert!(json.contains("\"type\":\"done\""));
    }
}

