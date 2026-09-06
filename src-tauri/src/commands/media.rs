// @author ixxxxoooo
//! 媒体能力 API — TTS 朗读 + OCR 文字识别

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
) -> Result<(), String> {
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
pub async fn tts_get_voices() -> Result<Vec<TtsVoice>, String> {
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

/// OCR 识别图片文字（macOS Vision 框架）
///
/// 性能优化：Swift OCR 工具预编译为二进制并缓存，避免每次 `swift -e` 冷启动解释执行。
/// 首次由 `warmup_ocr_binary` 在应用启动时后台编译，之后直接复用。
///
/// @param image_path 图片文件路径，或 base64 编码的图片数据（以 "base64:" 前缀标识）
/// @param languages 识别语言列表（如 ["zh-Hans", "en"]），默认自动检测

/// OCR Swift 工具源码（固定内容，图片路径/语言经命令行传入，预编译后缓存复用）
const OCR_SWIFT_SOURCE: &str = r#"
import Foundation
import Vision
import AppKit

let args = CommandLine.arguments
guard args.count >= 2 else {
    FileHandle.standardError.write("usage: fasty-ocr <imagePath> [langs]\n".data(using: .utf8)!)
    exit(2)
}
let imagePath = args[1]

guard let image = NSImage(contentsOfFile: imagePath),
      let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    print("{}")
    exit(1)
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = true
if args.count >= 3, !args[2].isEmpty {
    request.recognitionLanguages = args[2].components(separatedBy: ",")
}

let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
try? handler.perform([request])

var blocks: [[String: Any]] = []
var fullText = ""
if let results = request.results {
    for observation in results {
        if let candidate = observation.topCandidates(1).first {
            let bb = observation.boundingBox
            blocks.append([
                "text": candidate.string,
                "confidence": candidate.confidence,
                "x": bb.origin.x,
                "y": bb.origin.y,
                "width": bb.size.width,
                "height": bb.size.height
            ])
            fullText += candidate.string + "\n"
        }
    }
}

let output: [String: Any] = ["text": fullText.trimmingCharacters(in: .whitespacesAndNewlines), "blocks": blocks]
if let data = try? JSONSerialization.data(withJSONObject: output),
   let json = String(data: data, encoding: .utf8) {
    print(json)
}
"#;

/// OCR 并发锁：Vision 进程较重，串行执行避免多进程互相拖慢
static OCR_LOCK: Mutex<()> = Mutex::new(());

/// 确保 OCR 可执行文件存在（不存在则用 swiftc 预编译到缓存目录）
///
/// @return 可执行文件路径
fn ensure_ocr_binary() -> Result<std::path::PathBuf, String> {
    let cache_dir = dirs::cache_dir()
        .ok_or_else(|| "无法获取系统缓存目录".to_string())?
        .join("Fasty")
        .join("ocr");
    std::fs::create_dir_all(&cache_dir).map_err(|e| format!("创建 OCR 缓存目录失败: {e}"))?;

    let bin = cache_dir.join("fasty-ocr");
    if bin.exists() {
        return Ok(bin);
    }

    let src = cache_dir.join("fasty-ocr.swift");
    std::fs::write(&src, OCR_SWIFT_SOURCE).map_err(|e| format!("写入 OCR Swift 源码失败: {e}"))?;

    let out = Command::new("swiftc")
        .arg("-O")
        .arg("-o")
        .arg(&bin)
        .arg(&src)
        .output()
        .map_err(|e| format!("启动 swiftc 编译失败: {e}"))?;
    if !out.status.success() {
        return Err(format!(
            "OCR 工具编译失败: {}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }
    Ok(bin)
}

/// 预热 OCR 二进制（应用启动时后台调用，避免首次点击时等待编译）
pub fn warmup_ocr_binary() {
    std::thread::spawn(|| match ensure_ocr_binary() {
        Ok(_) => log::info!("OCR 工具已就绪"),
        Err(e) => log::warn!("OCR 工具预热失败: {e}"),
    });
}

#[tauri::command]
pub async fn ocr_recognize(
    plugin_id: Option<String>,
    image_path: String,
    languages: Option<Vec<String>>,
) -> Result<OcrResult, String> {
    require_permission(plugin_id.as_deref(), "media.ocr")?;
    tauri::async_runtime::spawn_blocking(move || {
        // 并发控制：Vision 进程较重，串行执行
        let _guard = OCR_LOCK.lock().map_err(|e| e.to_string())?;

        // 如果是 base64 数据，先写入临时文件
        let actual_path = if image_path.starts_with("base64:") {
            let b64 = &image_path[7..];
            use base64::Engine;
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(b64)
                .map_err(|e| format!("Base64 解码失败: {e}"))?;
            let tmp = std::env::temp_dir().join("fasty_ocr_tmp.png");
            std::fs::write(&tmp, bytes).map_err(|e| format!("写入临时文件失败: {e}"))?;
            tmp.to_string_lossy().to_string()
        } else {
            image_path.clone()
        };

        // 预编译二进制（首次编译后复用，避免 swift -e 冷启动开销）
        let bin = ensure_ocr_binary()?;
        let lang_arg = languages.unwrap_or_default().join(",");

        let mut cmd = Command::new(&bin);
        cmd.arg(&actual_path);
        if !lang_arg.is_empty() {
            cmd.arg(&lang_arg);
        }
        let output = cmd.output().map_err(|e| format!("OCR 执行失败: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("OCR 失败: {stderr}"));
        }

        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if stdout.is_empty() || stdout == "{}" {
            return Ok(OcrResult {
                text: String::new(),
                blocks: Vec::new(),
            });
        }

        let parsed: serde_json::Value =
            serde_json::from_str(&stdout).map_err(|e| format!("OCR 结果解析失败: {e}"))?;

        let text = parsed["text"].as_str().unwrap_or("").to_string();

        // 读取图片尺寸，用于把归一化坐标（左下原点）转为左上原点的像素坐标
        let (img_w, img_h) = image::image_dimensions(&actual_path).unwrap_or((0, 0));
        let blocks = parsed["blocks"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .map(|b| {
                        let nx = b["x"].as_f64().unwrap_or(0.0);
                        let ny = b["y"].as_f64().unwrap_or(0.0);
                        let nw = b["width"].as_f64().unwrap_or(0.0);
                        let nh = b["height"].as_f64().unwrap_or(0.0);
                        OcrBlock {
                            text: b["text"].as_str().unwrap_or("").to_string(),
                            confidence: b["confidence"].as_f64().unwrap_or(0.0),
                            // 左上原点像素坐标
                            x: (nx * img_w as f64).round(),
                            y: ((1.0 - ny - nh) * img_h as f64).round(),
                            width: (nw * img_w as f64).round(),
                            height: (nh * img_h as f64).round(),
                        }
                    })
                    .collect()
            })
            .unwrap_or_default();

        Ok(OcrResult { text, blocks })
    })
    .await
    .map_err(|e| format!("OCR 任务失败: {e}"))?
}
