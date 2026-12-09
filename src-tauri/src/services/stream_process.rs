// @author ixxxxoooo
//! 流式子进程执行器 — 逐行推送 stdout/stderr，并支持随时取消（kill）
//!
//! 与 Tauri 解耦：事件通过回调派发，便于单元测试；
//! `commands::stream` 负责把回调接到 `app.emit("stream-command", ..)`。

use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::time::Duration;

/// 轮询子进程退出 / 取消信号的间隔
const POLL_INTERVAL: Duration = Duration::from_millis(50);

/// 流式事件类型
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StreamEventKind {
    Stdout,
    Stderr,
    Error,
    Exit,
}

impl StreamEventKind {
    /// 事件名（与前端 `stream-command` 事件的 `event` 字段一致）
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stdout => "stdout",
            Self::Stderr => "stderr",
            Self::Error => "error",
            Self::Exit => "exit",
        }
    }
}

/// 事件回调：(事件类型, 文本数据, 退出码)
pub type StreamSink = Arc<dyn Fn(StreamEventKind, Option<String>, Option<i32>) + Send + Sync>;

/// 逐行读取管道并通过 sink 推送
fn spawn_line_reader<R>(
    pipe: R,
    kind: StreamEventKind,
    sink: StreamSink,
) -> std::thread::JoinHandle<()>
where
    R: std::io::Read + Send + 'static,
{
    std::thread::spawn(move || {
        for line in BufReader::new(pipe).lines() {
            match line {
                Ok(line) => sink(kind, Some(line), None),
                Err(e) => {
                    log::warn!("[stream] 读取子进程输出失败: {e}");
                    break;
                }
            }
        }
    })
}

/// 阻塞执行命令并流式推送输出；收到取消信号时 kill 子进程
///
/// 返回子进程退出码（被信号终止或启动失败为 None）。
/// 无论正常结束、失败还是被取消，最终都会派发一次 `Exit`（启动失败为 `Error`）。
pub fn run_streaming(
    cmd: &str,
    args: &[String],
    cancel: tokio::sync::watch::Receiver<bool>,
    sink: StreamSink,
) -> Option<i32> {
    let mut child = match Command::new(cmd)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(c) => c,
        Err(e) => {
            sink(
                StreamEventKind::Error,
                Some(format!("启动命令失败: {e}")),
                None,
            );
            return None;
        }
    };

    let readers: Vec<_> = [
        child
            .stdout
            .take()
            .map(|p| spawn_line_reader(p, StreamEventKind::Stdout, sink.clone())),
        child
            .stderr
            .take()
            .map(|p| spawn_line_reader(p, StreamEventKind::Stderr, sink.clone())),
    ]
    .into_iter()
    .flatten()
    .collect();

    let exit_code = wait_or_kill(&mut child, &cancel);

    for reader in readers {
        if reader.join().is_err() {
            log::warn!("[stream] 输出读取线程异常退出");
        }
    }
    sink(StreamEventKind::Exit, None, exit_code);
    exit_code
}

/// 轮询等待子进程退出；若收到取消信号则先 kill 再回收
fn wait_or_kill(
    child: &mut std::process::Child,
    cancel: &tokio::sync::watch::Receiver<bool>,
) -> Option<i32> {
    let mut killed = false;
    loop {
        if !killed && *cancel.borrow() {
            if let Err(e) = child.kill() {
                log::warn!("[stream] 终止子进程失败: {e}");
            }
            killed = true;
        }
        match child.try_wait() {
            Ok(Some(status)) => return status.code(),
            Ok(None) => std::thread::sleep(POLL_INTERVAL),
            Err(e) => {
                log::warn!("[stream] 等待子进程失败: {e}");
                return None;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;
    use std::time::Instant;

    type Events = Arc<Mutex<Vec<(StreamEventKind, Option<String>, Option<i32>)>>>;

    fn collecting_sink() -> (StreamSink, Events) {
        let events: Events = Arc::new(Mutex::new(Vec::new()));
        let sink_events = events.clone();
        let sink: StreamSink = Arc::new(move |kind, data, code| {
            sink_events.lock().unwrap().push((kind, data, code));
        });
        (sink, events)
    }

    #[test]
    fn test_streams_stdout_and_exit_code() {
        let (sink, events) = collecting_sink();
        let (_tx, rx) = tokio::sync::watch::channel(false);
        let code = run_streaming(
            "sh",
            &["-c".into(), "echo hello; echo oops 1>&2; exit 3".into()],
            rx,
            sink,
        );
        assert_eq!(code, Some(3));
        let events = events.lock().unwrap();
        assert!(events
            .iter()
            .any(|e| e.0 == StreamEventKind::Stdout && e.1.as_deref() == Some("hello")));
        assert!(events
            .iter()
            .any(|e| e.0 == StreamEventKind::Stderr && e.1.as_deref() == Some("oops")));
        assert_eq!(events.last().unwrap().0, StreamEventKind::Exit);
    }

    #[test]
    fn test_spawn_failure_emits_error() {
        let (sink, events) = collecting_sink();
        let (_tx, rx) = tokio::sync::watch::channel(false);
        let code = run_streaming("/nonexistent/fasty-cmd", &[], rx, sink);
        assert_eq!(code, None);
        assert_eq!(events.lock().unwrap()[0].0, StreamEventKind::Error);
    }

    #[test]
    fn test_cancel_kills_long_running_process() {
        let (sink, events) = collecting_sink();
        let (tx, rx) = tokio::sync::watch::channel(false);
        let start = Instant::now();
        let handle = std::thread::spawn(move || run_streaming("sleep", &["30".into()], rx, sink));
        std::thread::sleep(Duration::from_millis(200));
        tx.send(true).unwrap();
        handle.join().unwrap();
        assert!(
            start.elapsed() < Duration::from_secs(5),
            "取消后进程应被及时终止"
        );
        assert_eq!(
            events.lock().unwrap().last().unwrap().0,
            StreamEventKind::Exit
        );
    }
}
