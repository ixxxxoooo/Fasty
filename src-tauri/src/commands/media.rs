// @author ixxxxoooo
//! 媒体能力 API — TTS 朗读 + OCR 文字识别

use crate::error::AppResult;
use crate::services::permission_guard::require_permission;
use serde::{Deserialize, Serialize};
use std::process::Command;
use std::sync::Mutex;

// ─────────────────────── TTS 朗读 ───────────────────────

/// TTS 语音信息
#[derive(Debug, Serialize, Deserialize)]
pub struct TtsVoice {
    /// 语音名称
    pub name: String,
    /// 语言代码（如 zh-CN, en-US）
    pub language: String,
}

/// 当前正在朗读的进程（用于停止）
static TTS_PROCESS: Mutex<Option<u32>> = Mutex::new(None);

/// TTS 朗读文本（macOS say 命令）
///
/// @param text 要朗读的文本
/// @param rate 语速（词/分钟，默认 200）
/// @param voice 语音名称（如 "Ting-Ting"）
#[tauri::command]
pub async fn tts_speak(
    plugin_id: Option<String>,
    text: String,
    rate: Option<u32>,
    voice: Option<String>,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "media.tts")?;
    // 先停止当前朗读
    tts_stop_internal();

    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = Command::new("say");
        if let Some(ref v) = voice {
            cmd.arg("-v").arg(v);
        } else {
            // 智能根据文本内容推断默认语音：英文使用 Samantha，中文使用 Tingting
            let has_chinese = text.chars().any(|c| ('\u{4e00}'..='\u{9fff}').contains(&c));
            if has_chinese {
                cmd.arg("-v").arg("Tingting");
            } else {
                cmd.arg("-v").arg("Samantha");
            }
        }
        if let Some(r) = rate {
            cmd.arg("-r").arg(r.to_string());
        }
        cmd.arg(&text);

        let child = cmd.spawn().map_err(|e| format!("TTS 启动失败: {e}"))?;
        let pid = child.id();

        if let Ok(mut lock) = TTS_PROCESS.lock() {
            *lock = Some(pid);
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("TTS 任务失败: {e}"))?
}

/// 停止当前 TTS 朗读
#[tauri::command]
pub fn tts_stop() {
    tts_stop_internal();
}

/// 内部停止函数
fn tts_stop_internal() {
    if let Ok(mut lock) = TTS_PROCESS.lock() {
        if let Some(pid) = lock.take() {
            let _ = Command::new("kill").arg(pid.to_string()).spawn();
        }
    }
}

/// 获取可用的 TTS 语音列表
#[tauri::command]
pub async fn tts_get_voices() -> AppResult<Vec<TtsVoice>> {
    tauri::async_runtime::spawn_blocking(|| {
        let output = Command::new("say")
            .arg("-v")
            .arg("?")
            .output()
            .map_err(|e| format!("获取语音列表失败: {e}"))?;

        let text = String::from_utf8_lossy(&output.stdout);
        let mut voices = Vec::new();

        for line in text.lines() {
            // 格式: "Name    lang_code  # description"
            let parts: Vec<&str> = line.splitn(2, char::is_whitespace).collect();
            if parts.len() >= 2 {
                let name = parts[0].trim().to_string();
                let rest = parts[1].trim();
                let lang = rest
                    .split_whitespace()
                    .next()
                    .unwrap_or("unknown")
                    .to_string();
                voices.push(TtsVoice {
                    name,
                    language: lang,
                });
            }
        }
        Ok(voices)
    })
    .await
    .map_err(|e| format!("获取语音任务失败: {e}"))?
}

// ─────────────────────── OCR 文字识别 ───────────────────────

/// OCR 识别结果
#[derive(Debug, Serialize, Deserialize)]
pub struct OcrResult {
    /// 识别出的全部文本
    pub text: String,
    /// 识别的文本块列表（含坐标）
    pub blocks: Vec<OcrBlock>,
}

/// OCR 文本块
#[derive(Debug, Serialize, Deserialize)]
pub struct OcrBlock {
    /// 文本内容
    pub text: String,
    /// 置信度 0-1
    pub confidence: f64,
    /// 文本块左上角 X（原图像素坐标）
    pub x: f64,
    /// 文本块左上角 Y（原图像素坐标，原点在左上）
    pub y: f64,
    /// 文本块宽度（原图像素坐标）
    pub width: f64,
    /// 文本块高度（原图像素坐标）
    pub height: f64,
}

/// OCR 预热由专用后台队列完成，终端用户不需要安装编译器。
pub fn warmup_ocr_engine() {
    crate::services::ocr_service::warmup();
}

#[tauri::command]
pub async fn ocr_recognize(
    plugin_id: Option<String>,
    image_path: String,
    languages: Option<Vec<String>>,
) -> AppResult<OcrResult> {
    require_permission(plugin_id.as_deref(), "media.ocr")?;
    log::debug!("OCR request from {:?}", plugin_id);
    crate::services::ocr_service::recognize(image_path, languages).await
}
