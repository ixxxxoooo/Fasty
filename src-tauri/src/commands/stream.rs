// @author ixxxxoooo
//! 流式通信 API — WebSocket / SSE / 流式命令输出 / 下载管理

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::Mutex;
use tauri::Emitter;

// ─────────────────────── 连接管理 ───────────────────────

/// 活跃连接存储（全局单例）
static CONNECTIONS: std::sync::LazyLock<Arc<Mutex<HashMap<String, ConnectionHandle>>>> =
    std::sync::LazyLock::new(|| Arc::new(Mutex::new(HashMap::new())));

/// 活跃下载存储
static DOWNLOADS: std::sync::LazyLock<Arc<Mutex<HashMap<String, DownloadHandle>>>> =
    std::sync::LazyLock::new(|| Arc::new(Mutex::new(HashMap::new())));

/// 连接句柄（用于取消）
struct ConnectionHandle {
    cancel: tokio::sync::watch::Sender<bool>,
}

/// 下载句柄
struct DownloadHandle {
    cancel: tokio::sync::watch::Sender<bool>,
    paused: Arc<std::sync::atomic::AtomicBool>,
}

/// 生成唯一连接 ID
fn gen_id(prefix: &str) -> String {
    format!("{}_{}", prefix, uuid::Uuid::new_v4().to_string().split('-').next().unwrap_or("0"))
}

// ─────────────────────── WebSocket ───────────────────────

/// WebSocket 消息事件载荷
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WsMessage {
    #[serde(rename = "pluginId")]
    pub plugin_id: Option<String>,
    /// 连接 ID
    pub id: String,
    /// 消息类型: message / open / close / error
    pub event: String,
    /// 消息内容
    pub data: Option<String>,
}

/// 建立 WebSocket 连接（消息通过 Tauri 事件 `ws-message` 推送到前端）
///
/// @param url WebSocket 服务地址（ws:// 或 wss://）
/// @param plugin_id 调用方插件 ID
/// @returns 连接 ID
#[tauri::command]
pub async fn websocket_connect(
    url: String,
    app: tauri::AppHandle,
    plugin_id: Option<String>,
) -> Result<String, String> {
    crate::services::permission_guard::require_permission(plugin_id.as_deref(), "network")?;

    let conn_id = gen_id("ws");
    let (cancel_tx, mut cancel_rx) = tokio::sync::watch::channel(false);

    CONNECTIONS.lock().await.insert(
        conn_id.clone(),
        ConnectionHandle { cancel: cancel_tx },
    );

    let id = conn_id.clone();
    let app2 = app.clone();

    tokio::spawn(async move {
        use futures_util::{SinkExt, StreamExt};
        use tokio_tungstenite::connect_async;

        match connect_async(&url).await {
            Ok((ws_stream, _)) => {
                let _ = app2.emit("ws-message", WsMessage {
                    plugin_id: plugin_id.clone(),
                    id: id.clone(),
                    event: "open".into(),
                    data: None,
                });

                let (mut write, mut read) = ws_stream.split();
                // 存储 write 端用于发送（简化：通过 channel 转发）
                let (msg_tx, mut msg_rx) = tokio::sync::mpsc::channel::<String>(64);

                // 注册发送通道
                {
                    // 通过事件系统让前端可以发送消息
                    // 使用全局 channel 映射
                    WS_SENDERS.lock().await.insert(id.clone(), msg_tx);
                }

                loop {
                    tokio::select! {
                        _ = cancel_rx.changed() => {
                            let _ = write.close().await;
                            break;
                        }
                        msg = msg_rx.recv() => {
                            if let Some(text) = msg {
                                use tokio_tungstenite::tungstenite::Message;
                                let _ = write.send(Message::Text(text.into())).await;
                            }
                        }
                        frame = read.next() => {
                            match frame {
                                Some(Ok(msg)) => {
                                    if msg.is_text() || msg.is_binary() {
                                        let _ = app2.emit("ws-message", WsMessage {
                    plugin_id: plugin_id.clone(),
                                            id: id.clone(),
                                            event: "message".into(),
                                            data: Some(msg.to_text().unwrap_or("").to_string()),
                                        });
                                    } else if msg.is_close() {
                                        let _ = app2.emit("ws-message", WsMessage {
                    plugin_id: plugin_id.clone(),
                                            id: id.clone(),
                                            event: "close".into(),
                                            data: None,
                                        });
                                        break;
                                    }
                                }
                                Some(Err(e)) => {
                                    let _ = app2.emit("ws-message", WsMessage {
                    plugin_id: plugin_id.clone(),
                                        id: id.clone(),
                                        event: "error".into(),
                                        data: Some(e.to_string()),
                                    });
                                    break;
                                }
                                None => break,
                            }
                        }
                    }
                }

                // 清理
                WS_SENDERS.lock().await.remove(&id);
                CONNECTIONS.lock().await.remove(&id);
            }
            Err(e) => {
                let _ = app2.emit("ws-message", WsMessage {
                    plugin_id: plugin_id.clone(),
                    id: id.clone(),
                    event: "error".into(),
                    data: Some(format!("连接失败: {e}")),
                });
                CONNECTIONS.lock().await.remove(&id);
            }
        }
    });

    Ok(conn_id)
}

/// WebSocket 发送通道映射
static WS_SENDERS: std::sync::LazyLock<Arc<Mutex<HashMap<String, tokio::sync::mpsc::Sender<String>>>>> =
    std::sync::LazyLock::new(|| Arc::new(Mutex::new(HashMap::new())));

/// 通过 WebSocket 连接发送消息
#[tauri::command]
pub async fn websocket_send(id: String, message: String) -> Result<(), String> {
    let sender = WS_SENDERS
        .lock()
        .await
        .get(&id)
        .cloned()
        .ok_or_else(|| format!("WebSocket 连接不存在: {id}"))?;
    sender.send(message).await.map_err(|e| format!("发送失败: {e}"))
}

/// 关闭 WebSocket 连接
#[tauri::command]
pub async fn websocket_close(id: String) -> Result<(), String> {
    if let Some(handle) = CONNECTIONS.lock().await.remove(&id) {
        let _ = handle.cancel.send(true);
    }
    Ok(())
}

// ─────────────────────── SSE ───────────────────────

/// SSE 事件载荷
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SseEvent {
    #[serde(rename = "pluginId")]
    pub plugin_id: Option<String>,
    /// 连接 ID
    pub id: String,
    /// 事件类型: message / open / close / error
    pub event: String,
    /// SSE 事件名（如 "data"、自定义事件名）
    pub event_type: Option<String>,
    /// 数据内容
    pub data: Option<String>,
}

/// 建立 SSE 连接（事件通过 `sse-event` 推送到前端）
///
/// @param url SSE 服务地址
/// @param headers 自定义请求头
/// @param plugin_id 调用方插件 ID
/// @returns 连接 ID
#[tauri::command]
pub async fn sse_connect(
    url: String,
    headers: Option<HashMap<String, String>>,
    app: tauri::AppHandle,
    plugin_id: Option<String>,
) -> Result<String, String> {
    crate::services::permission_guard::require_permission(plugin_id.as_deref(), "network")?;

    let conn_id = gen_id("sse");
    let (cancel_tx, mut cancel_rx) = tokio::sync::watch::channel(false);

    CONNECTIONS.lock().await.insert(
        conn_id.clone(),
        ConnectionHandle { cancel: cancel_tx },
    );

    let id = conn_id.clone();

    tokio::spawn(async move {
        use futures_util::StreamExt;

        let client = reqwest::Client::new();
        let mut req = client.get(&url).header("Accept", "text/event-stream");
        if let Some(h) = headers {
            for (k, v) in h {
                req = req.header(&k, &v);
            }
        }

        match req.send().await {
            Ok(resp) => {
                let _ = app.emit("sse-event", SseEvent {
                    plugin_id: plugin_id.clone(),
                    id: id.clone(),
                    event: "open".into(),
                    event_type: None,
                    data: None,
                });

                let mut stream = resp.bytes_stream();
                let mut buffer = String::new();

                loop {
                    tokio::select! {
                        _ = cancel_rx.changed() => break,
                        chunk = stream.next() => {
                            match chunk {
                                Some(Ok(bytes)) => {
                                    buffer.push_str(&String::from_utf8_lossy(&bytes));
                                    // 解析 SSE 格式
                                    while let Some(pos) = buffer.find("\n\n") {
                                        let event_text = buffer[..pos].to_string();
                                        buffer = buffer[pos + 2..].to_string();

                                        let mut event_type = None;
                                        let mut data_lines = Vec::new();

                                        for line in event_text.lines() {
                                            if let Some(rest) = line.strip_prefix("event:") {
                                                event_type = Some(rest.trim().to_string());
                                            } else if let Some(rest) = line.strip_prefix("data:") {
                                                data_lines.push(rest.trim().to_string());
                                            }
                                        }

                                        if !data_lines.is_empty() {
                                            let _ = app.emit("sse-event", SseEvent {
                    plugin_id: plugin_id.clone(),
                                                id: id.clone(),
                                                event: "message".into(),
                                                event_type,
                                                data: Some(data_lines.join("\n")),
                                            });
                                        }
                                    }
                                }
                                Some(Err(e)) => {
                                    let _ = app.emit("sse-event", SseEvent {
                    plugin_id: plugin_id.clone(),
                                        id: id.clone(),
                                        event: "error".into(),
                                        event_type: None,
                                        data: Some(e.to_string()),
                                    });
                                    break;
                                }
                                None => break,
                            }
                        }
                    }
                }

                let _ = app.emit("sse-event", SseEvent {
                    plugin_id: plugin_id.clone(),
                    id: id.clone(),
                    event: "close".into(),
                    event_type: None,
                    data: None,
                });
                CONNECTIONS.lock().await.remove(&id);
            }
            Err(e) => {
                let _ = app.emit("sse-event", SseEvent {
                    plugin_id: plugin_id.clone(),
                    id: id.clone(),
                    event: "error".into(),
                    event_type: None,
                    data: Some(format!("SSE 连接失败: {e}")),
                });
                CONNECTIONS.lock().await.remove(&id);
            }
        }
    });

    Ok(conn_id)
}

/// 关闭 SSE 连接
#[tauri::command]
pub async fn sse_close(id: String) -> Result<(), String> {
    if let Some(handle) = CONNECTIONS.lock().await.remove(&id) {
        let _ = handle.cancel.send(true);
    }
    Ok(())
}

// ─────────────────────── 流式命令输出 ───────────────────────

/// 流式命令输出事件载荷
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StreamCommandEvent {
    #[serde(rename = "pluginId")]
    pub plugin_id: Option<String>,
    /// 进程 ID
    pub id: String,
    /// 事件类型: stdout / stderr / exit / error
    pub event: String,
    /// 输出内容
    pub data: Option<String>,
    /// 退出码（仅 exit 事件）
    pub exit_code: Option<i32>,
}

/// 以流式方式执行系统命令（stdout/stderr 通过 `stream-command` 事件实时推送）
///
/// @param cmd 命令
/// @param args 参数列表
/// @param plugin_id 调用方插件 ID
/// @returns 流 ID（用于终止进程）
#[tauri::command]
pub async fn stream_command(
    cmd: String,
    args: Vec<String>,
    app: tauri::AppHandle,
    plugin_id: Option<String>,
) -> Result<String, String> {
    crate::services::permission_guard::require_permission(plugin_id.as_deref(), "shell.execute")?;
    crate::services::command_guard::validate_command(plugin_id.as_deref(), &cmd, &args)?;

    let stream_id = gen_id("cmd");
    let (cancel_tx, cancel_rx) = tokio::sync::watch::channel(false);

    CONNECTIONS.lock().await.insert(
        stream_id.clone(),
        ConnectionHandle { cancel: cancel_tx },
    );

    let id = stream_id.clone();

    // 使用 std::process 配合线程来流式读取
    std::thread::spawn(move || {
        use std::io::{BufRead, BufReader};
        use std::process::{Command, Stdio};

        let mut child = match Command::new(&cmd)
            .args(&args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
        {
            Ok(c) => c,
            Err(e) => {
                let _ = app.emit("stream-command", StreamCommandEvent {
                    plugin_id: plugin_id.clone(),
                    id: id.clone(),
                    event: "error".into(),
                    data: Some(format!("启动命令失败: {e}")),
                    exit_code: None,
                });
                return;
            }
        };

        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        // 读取 stdout（新线程）
        let app_out = app.clone();
        let id_out = id.clone();
        let stdout_plugin_id = plugin_id.clone();
        let stdout_handle = stdout.map(|pipe| {
            let plugin_id = stdout_plugin_id;
            std::thread::spawn(move || {
                let reader = BufReader::new(pipe);
                for line in reader.lines() {
                    if let Ok(line) = line {
                        let _ = app_out.emit("stream-command", StreamCommandEvent {
                    plugin_id: plugin_id.clone(),
                            id: id_out.clone(),
                            event: "stdout".into(),
                            data: Some(line),
                            exit_code: None,
                        });
                    }
                }
            })
        });

        // 读取 stderr（新线程）
        let app_err = app.clone();
        let id_err = id.clone();
        let stderr_plugin_id = plugin_id.clone();
        let stderr_handle = stderr.map(|pipe| {
            let plugin_id = stderr_plugin_id;
            std::thread::spawn(move || {
                let reader = BufReader::new(pipe);
                for line in reader.lines() {
                    if let Ok(line) = line {
                        let _ = app_err.emit("stream-command", StreamCommandEvent {
                    plugin_id: plugin_id.clone(),
                            id: id_err.clone(),
                            event: "stderr".into(),
                            data: Some(line),
                            exit_code: None,
                        });
                    }
                }
            })
        });

        // 等待子线程完成
        if let Some(h) = stdout_handle { let _ = h.join(); }
        if let Some(h) = stderr_handle { let _ = h.join(); }

        // 等待进程退出
        let exit_code = child.wait().ok().and_then(|s| s.code());
        let _ = app.emit("stream-command", StreamCommandEvent {
                    plugin_id: plugin_id.clone(),
            id: id.clone(),
            event: "exit".into(),
            data: None,
            exit_code,
        });

        let rt = tokio::runtime::Handle::current();
        rt.block_on(async {
            CONNECTIONS.lock().await.remove(&id);
        });
        let _ = cancel_rx; // 保持引用
    });

    Ok(stream_id)
}

/// 终止流式命令进程
#[tauri::command]
pub async fn stream_command_kill(id: String) -> Result<(), String> {
    if let Some(handle) = CONNECTIONS.lock().await.remove(&id) {
        let _ = handle.cancel.send(true);
    }
    Ok(())
}

// ─────────────────────── 下载管理 ───────────────────────

/// 下载进度事件载荷
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadProgress {
    #[serde(rename = "pluginId")]
    pub plugin_id: Option<String>,
    /// 下载 ID
    pub id: String,
    /// 事件类型: progress / complete / error / paused / resumed / cancelled
    pub event: String,
    /// 已下载字节数
    pub downloaded: u64,
    /// 总字节数（可能为 0 表示未知）
    pub total: u64,
    /// 保存路径
    pub save_path: Option<String>,
    /// 错误信息
    pub error: Option<String>,
}

/// 下载文件（进度通过 `download-progress` 事件推送）
///
/// @param url 文件 URL
/// @param save_path 保存路径
/// @param headers 自定义请求头
/// @param plugin_id 调用方插件 ID
/// @returns 下载 ID
#[tauri::command]
pub async fn download_file(
    url: String,
    save_path: String,
    headers: Option<HashMap<String, String>>,
    app: tauri::AppHandle,
    plugin_id: Option<String>,
) -> Result<String, String> {
    crate::services::permission_guard::require_permission(plugin_id.as_deref(), "network")?;

    let dl_id = gen_id("dl");
    let (cancel_tx, mut cancel_rx) = tokio::sync::watch::channel(false);
    let paused = Arc::new(std::sync::atomic::AtomicBool::new(false));

    DOWNLOADS.lock().await.insert(
        dl_id.clone(),
        DownloadHandle {
            cancel: cancel_tx,
            paused: paused.clone(),
        },
    );

    let id = dl_id.clone();

    tokio::spawn(async move {
        use futures_util::StreamExt;
        use tokio::io::AsyncWriteExt;

        let client = reqwest::Client::new();
        let mut req = client.get(&url);
        if let Some(h) = headers {
            for (k, v) in h {
                req = req.header(&k, &v);
            }
        }

        match req.send().await {
            Ok(resp) => {
                let total = resp.content_length().unwrap_or(0);
                let mut downloaded: u64 = 0;

                let file = match tokio::fs::File::create(&save_path).await {
                    Ok(f) => f,
                    Err(e) => {
                        let _ = app.emit("download-progress", DownloadProgress {
                    plugin_id: plugin_id.clone(),
                            id: id.clone(),
                            event: "error".into(),
                            downloaded: 0,
                            total,
                            save_path: Some(save_path.clone()),
                            error: Some(format!("创建文件失败: {e}")),
                        });
                        return;
                    }
                };
                let mut writer = tokio::io::BufWriter::new(file);
                let mut stream = resp.bytes_stream();

                loop {
                    // 检查暂停
                    while paused.load(std::sync::atomic::Ordering::Relaxed) {
                        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
                        if *cancel_rx.borrow() {
                            break;
                        }
                    }

                    tokio::select! {
                        _ = cancel_rx.changed() => {
                            let _ = app.emit("download-progress", DownloadProgress {
                    plugin_id: plugin_id.clone(),
                                id: id.clone(),
                                event: "cancelled".into(),
                                downloaded,
                                total,
                                save_path: Some(save_path.clone()),
                                error: None,
                            });
                            break;
                        }
                        chunk = stream.next() => {
                            match chunk {
                                Some(Ok(bytes)) => {
                                    if writer.write_all(&bytes).await.is_err() {
                                        let _ = app.emit("download-progress", DownloadProgress {
                    plugin_id: plugin_id.clone(),
                                            id: id.clone(),
                                            event: "error".into(),
                                            downloaded,
                                            total,
                                            save_path: Some(save_path.clone()),
                                            error: Some("写入文件失败".into()),
                                        });
                                        break;
                                    }
                                    downloaded += bytes.len() as u64;
                                    let _ = app.emit("download-progress", DownloadProgress {
                    plugin_id: plugin_id.clone(),
                                        id: id.clone(),
                                        event: "progress".into(),
                                        downloaded,
                                        total,
                                        save_path: Some(save_path.clone()),
                                        error: None,
                                    });
                                }
                                Some(Err(e)) => {
                                    let _ = app.emit("download-progress", DownloadProgress {
                    plugin_id: plugin_id.clone(),
                                        id: id.clone(),
                                        event: "error".into(),
                                        downloaded,
                                        total,
                                        save_path: Some(save_path.clone()),
                                        error: Some(e.to_string()),
                                    });
                                    break;
                                }
                                None => {
                                    let _ = writer.flush().await;
                                    let _ = app.emit("download-progress", DownloadProgress {
                    plugin_id: plugin_id.clone(),
                                        id: id.clone(),
                                        event: "complete".into(),
                                        downloaded,
                                        total,
                                        save_path: Some(save_path.clone()),
                                        error: None,
                                    });
                                    break;
                                }
                            }
                        }
                    }
                }

                DOWNLOADS.lock().await.remove(&id);
            }
            Err(e) => {
                let _ = app.emit("download-progress", DownloadProgress {
                    plugin_id: plugin_id.clone(),
                    id: id.clone(),
                    event: "error".into(),
                    downloaded: 0,
                    total: 0,
                    save_path: Some(save_path),
                    error: Some(format!("下载请求失败: {e}")),
                });
                DOWNLOADS.lock().await.remove(&id);
            }
        }
    });

    Ok(dl_id)
}

/// 暂停下载
#[tauri::command]
pub async fn download_pause(id: String) -> Result<(), String> {
    let downloads = DOWNLOADS.lock().await;
    if let Some(handle) = downloads.get(&id) {
        handle.paused.store(true, std::sync::atomic::Ordering::Relaxed);
        Ok(())
    } else {
        Err(format!("下载任务不存在: {id}"))
    }
}

/// 恢复下载
#[tauri::command]
pub async fn download_resume(id: String) -> Result<(), String> {
    let downloads = DOWNLOADS.lock().await;
    if let Some(handle) = downloads.get(&id) {
        handle.paused.store(false, std::sync::atomic::Ordering::Relaxed);
        Ok(())
    } else {
        Err(format!("下载任务不存在: {id}"))
    }
}

/// 取消下载
#[tauri::command]
pub async fn download_cancel(id: String) -> Result<(), String> {
    if let Some(handle) = DOWNLOADS.lock().await.remove(&id) {
        let _ = handle.cancel.send(true);
    }
    Ok(())
}
