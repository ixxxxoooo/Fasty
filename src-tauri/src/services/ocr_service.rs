// @author ixxxxoooo
//! 有界 OCR 队列：原生 Vision 常驻进程，真实预热，超时和失效响应隔离。
use crate::commands::media::OcrResult;
use crate::error::AppResult;
use std::sync::{mpsc, OnceLock};
use std::time::{Duration, Instant};
use tokio::sync::oneshot;

const MAX_INPUT_BYTES: usize = 32 * 1024 * 1024;
const MAX_PIXELS: u64 = 40_000_000;
const DEADLINE: Duration = Duration::from_secs(15);
struct Job {
    path: String,
    languages: Vec<String>,
    deadline: Instant,
    response: oneshot::Sender<AppResult<OcrResult>>,
}
static QUEUE: OnceLock<mpsc::SyncSender<Job>> = OnceLock::new();

fn queue() -> &'static mpsc::SyncSender<Job> {
    QUEUE.get_or_init(|| {
        let (sender, receiver) = mpsc::sync_channel::<Job>(2);
        std::thread::spawn(move || {
            #[cfg(target_os = "macos")]
            unsafe {
                fasty_ocr_warmup();
            }
            log::info!("OCR native warmup completed");
            for job in receiver {
                if job.response.is_closed() || Instant::now() >= job.deadline {
                    continue;
                }
                let start = Instant::now();
                let result = recognize_job(&job.path, &job.languages);
                log::debug!("OCR completed in {:?}", start.elapsed());
                let _ = job.response.send(result);
            }
        });
        sender
    })
}

pub fn warmup() {
    let _ = queue();
}

pub async fn recognize(path: String, languages: Option<Vec<String>>) -> AppResult<OcrResult> {
    if path.is_empty() || path.len() > MAX_INPUT_BYTES * 4 / 3 + 16 {
        return Err("Invalid OCR image size".into());
    }
    let languages = languages
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| vec!["zh-Hans".into(), "en".into()]);
    if languages.len() > 8
        || languages.iter().any(|s| {
            s.is_empty()
                || s.len() > 32
                || !s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
        })
    {
        return Err("Invalid OCR languages".into());
    }
    let (response, receiver) = oneshot::channel();
    queue()
        .try_send(Job {
            path,
            languages,
            deadline: Instant::now() + DEADLINE,
            response,
        })
        .map_err(|_| "OCR is busy; retry shortly".to_string())?;
    Ok(tokio::time::timeout(DEADLINE, receiver)
        .await
        .map_err(|_| "OCR recognition timed out".to_string())?
        .map_err(|_| "OCR worker unavailable".to_string())??)
}

fn recognize_job(path: &str, languages: &[String]) -> AppResult<OcrResult> {
    use base64::Engine;
    use std::io::Write;
    let mut temporary = None;
    let actual_path = if let Some(data) = path.strip_prefix("base64:") {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(data)
            .map_err(|e| e.to_string())?;
        if bytes.len() > MAX_INPUT_BYTES {
            return Err("OCR image is too large".into());
        }
        let mut file = tempfile::NamedTempFile::new().map_err(|e| e.to_string())?;
        file.write_all(&bytes).map_err(|e| e.to_string())?;
        let name = file.path().to_string_lossy().into_owned();
        temporary = Some(file);
        name
    } else {
        path.to_string()
    };
    let size = std::fs::metadata(&actual_path)
        .map_err(|e| e.to_string())?
        .len();
    if size > MAX_INPUT_BYTES as u64 {
        return Err("OCR image is too large".into());
    }
    let reader = image::ImageReader::open(&actual_path)
        .map_err(|e| e.to_string())?
        .with_guessed_format()
        .map_err(|e| e.to_string())?;
    let (width, height) = reader.into_dimensions().map_err(|e| e.to_string())?;
    if width == 0 || height == 0 || u64::from(width) * u64::from(height) > MAX_PIXELS {
        return Err("OCR image dimensions exceed limit".into());
    }
    let result = native_recognize(&actual_path, languages);
    drop(temporary);
    result
}

#[cfg(target_os = "macos")]
extern "C" {
    fn fasty_ocr_recognize(
        path: *const std::ffi::c_char,
        languages: *const std::ffi::c_char,
    ) -> *mut std::ffi::c_char;
    fn fasty_ocr_free(result: *mut std::ffi::c_char);
    fn fasty_ocr_warmup();
}

#[cfg(target_os = "macos")]
fn native_recognize(path: &str, languages: &[String]) -> AppResult<OcrResult> {
    use std::ffi::{CStr, CString};
    let path = CString::new(path).map_err(|e| e.to_string())?;
    let languages = CString::new(languages.join(",")).map_err(|e| e.to_string())?;
    let raw = unsafe { fasty_ocr_recognize(path.as_ptr(), languages.as_ptr()) };
    if raw.is_null() {
        return Err("OCR returned no result".into());
    }
    let json = unsafe { CStr::from_ptr(raw).to_string_lossy().into_owned() };
    unsafe {
        fasty_ocr_free(raw);
    }
    let value: serde_json::Value = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    if let Some(error) = value.get("error").and_then(|v| v.as_str()) {
        return Err(error.into());
    }
    Ok(serde_json::from_value(value).map_err(|e| e.to_string())?)
}

#[cfg(not(target_os = "macos"))]
fn native_recognize(_path: &str, _languages: &[String]) -> AppResult<OcrResult> {
    Err("OCR requires macOS".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn rejects_invalid_input_before_queueing() {
        assert!(recognize(String::new(), None).await.is_err());
        assert!(
            recognize("image.png".into(), Some(vec!["invalid,language".into()]))
                .await
                .is_err()
        );
    }
    #[test]
    fn rejects_corrupt_image() {
        assert!(recognize_job("base64:aW52YWxpZA==", &[]).is_err());
    }
    #[cfg(target_os = "macos")]
    #[tokio::test]
    async fn recognizes_real_image_via_native_queue() {
        use base64::Engine;
        let image = include_bytes!("../../tests/fixtures/ocr.png");
        let encoded = base64::engine::general_purpose::STANDARD.encode(image);
        let result = recognize(format!("base64:{encoded}"), None).await.unwrap();
        assert!(
            result
                .text
                .contains("Fasty OCR performance test 1234567890"),
            "{}",
            result.text
        );
        assert!(
            result.text.contains("首次文字识别性能测试"),
            "{}",
            result.text
        );
        assert!(!result.blocks.is_empty());
    }
}
