// @author ixxxxoooo
//! HTTP 请求 + 进程执行 API — 为插件提供网络和命令执行能力

use crate::error::AppResult;
use crate::services::command_guard::validate_command;
use crate::services::permission_guard::require_permission;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::OnceLock;

/// 全局 HTTP 客户端单例（连接池复用，避免每次请求重建）
static HTTP_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

/// 获取复用的 reqwest 客户端
pub(crate) fn get_client() -> &'static reqwest::Client {
    HTTP_CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .pool_max_idle_per_host(5)
            .timeout(std::time::Duration::from_secs(30))
            .build()
            .expect("初始化 HTTP 客户端失败")
    })
}

/// HTTP 请求选项
#[derive(Debug, Deserialize)]
pub struct HttpRequestOptions {
    /// 请求 URL
    pub url: String,
    /// 请求方法：GET / POST / PUT / DELETE / PATCH
    pub method: Option<String>,
    /// 请求头
    pub headers: Option<HashMap<String, String>>,
    /// 请求体（字符串）
    pub body: Option<String>,
    /// 超时时间（毫秒），默认 30000
    pub timeout: Option<u64>,
}

/// HTTP 响应
#[derive(Debug, Serialize, Deserialize)]
pub struct HttpResponse {
    /// 状态码
    pub status: u16,
    /// 响应头
    pub headers: HashMap<String, String>,
    /// 响应体（字符串）
    pub body: String,
}

/// 发送 HTTP 请求
///
/// # 参数
/// - `options`: HTTP 请求选项
/// - `plugin_id`: 调用方插件 ID（系统调用传 None）
#[tauri::command]
pub async fn http_request(
    options: HttpRequestOptions,
    plugin_id: Option<String>,
) -> AppResult<HttpResponse> {
    require_permission(plugin_id.as_deref(), "network")?;

    let client = get_client();
    let method_str = options.method.unwrap_or_else(|| "GET".to_string());
    let method: reqwest::Method = method_str
        .parse()
        .map_err(|_| format!("无效的 HTTP 方法: {method_str}"))?;

    let timeout_ms = options.timeout.unwrap_or(30_000);
    let mut req = client
        .request(method, &options.url)
        .timeout(std::time::Duration::from_millis(timeout_ms));

    if let Some(headers) = options.headers {
        for (k, v) in headers {
            req = req.header(&k, &v);
        }
    }
    if let Some(body) = options.body {
        req = req.body(body);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("HTTP 请求失败: {e}"))?;

    let status = resp.status().as_u16();
    let headers: HashMap<String, String> = resp
        .headers()
        .iter()
        .map(|(k, v)| (k.to_string(), v.to_str().unwrap_or("").to_string()))
        .collect();
    let body = resp
        .text()
        .await
        .map_err(|e| format!("读取响应体失败: {e}"))?;

    Ok(HttpResponse {
        status,
        headers,
        body,
    })
}

/// 命令执行结果
#[derive(Debug, Serialize, Deserialize)]
pub struct CommandResult {
    /// 标准输出
    pub stdout: String,
    /// 标准错误
    pub stderr: String,
    /// 退出码
    pub exit_code: Option<i32>,
}

/// 在阻塞线程池中执行系统命令
fn run_exec_command(cmd: String, args: Vec<String>) -> AppResult<CommandResult> {
    let output = std::process::Command::new(&cmd)
        .args(&args)
        .output()
        .map_err(|e| format!("执行命令失败: {e}"))?;

    Ok(CommandResult {
        stdout: String::from_utf8_lossy(&output.stdout).to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).to_string(),
        exit_code: output.status.code(),
    })
}

/// 执行系统命令并返回结果（async + spawn_blocking，避免阻塞 IPC 线程）
///
/// # 参数
/// - `cmd`: 命令
/// - `args`: 参数列表
/// - `plugin_id`: 调用方插件 ID
#[tauri::command]
pub async fn exec_command(
    cmd: String,
    args: Vec<String>,
    plugin_id: Option<String>,
) -> AppResult<CommandResult> {
    require_permission(plugin_id.as_deref(), "shell.execute")?;
    validate_command(plugin_id.as_deref(), &cmd, &args)?;
    tauri::async_runtime::spawn_blocking(move || run_exec_command(cmd, args))
        .await
        .map_err(|e| format!("命令执行任务失败: {e}"))?
}

/// 启动后台进程（非阻塞）
///
/// # 参数
/// - `cmd`: 命令
/// - `args`: 参数列表
/// - `plugin_id`: 调用方插件 ID
#[tauri::command]
pub async fn spawn_process(
    cmd: String,
    args: Vec<String>,
    plugin_id: Option<String>,
) -> AppResult<u32> {
    require_permission(plugin_id.as_deref(), "shell.execute")?;
    validate_command(plugin_id.as_deref(), &cmd, &args)?;
    tauri::async_runtime::spawn_blocking(move || {
        let child = std::process::Command::new(&cmd)
            .args(&args)
            .spawn()
            .map_err(|e| format!("启动进程失败: {e}"))?;
        Ok(child.id())
    })
    .await
    .map_err(|e| format!("启动进程任务失败: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_run_exec_command_echo() {
        let result = run_exec_command("echo".to_string(), vec!["hello".to_string()]).unwrap();
        assert_eq!(result.stdout.trim(), "hello");
        assert_eq!(result.exit_code, Some(0));
    }

    #[test]
    fn test_run_exec_command_nonexistent() {
        let result = run_exec_command("nonexistent_cmd_xyz_fasty".to_string(), vec![]);
        assert!(result.is_err());
    }

    #[test]
    fn test_exec_command_system_caller() {
        let result = tauri::async_runtime::block_on(exec_command(
            "echo".to_string(),
            vec!["ok".to_string()],
            None,
        ))
        .unwrap();
        assert_eq!(result.stdout.trim(), "ok");
    }

    #[test]
    fn test_spawn_process_system_caller() {
        let pid = tauri::async_runtime::block_on(spawn_process(
            "sleep".to_string(),
            vec!["0".to_string()],
            None,
        ))
        .unwrap();
        assert!(pid > 0);
    }
}
