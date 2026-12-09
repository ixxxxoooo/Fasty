// @author ixxxxoooo
//! 图片跨窗口只传文件路径；二进制上传避免 Base64 和巨大 JSON 字符串。
use crate::error::AppResult;
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri::{
    ipc::{InvokeBody, Request},
    Manager,
};
const MAX_IMAGE_BYTES: usize = 64 * 1024 * 1024;
const MAX_IMAGE_PIXELS: u64 = 80_000_000;

pub fn asset_dir() -> AppResult<PathBuf> {
    let dir = dirs::home_dir()
        .ok_or("Home directory unavailable")?
        .join(".fasty/image-assets");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

pub fn validate_image(path: &Path) -> AppResult<()> {
    if !path.is_file()
        || fs::metadata(path).map_err(|e| e.to_string())?.len() > MAX_IMAGE_BYTES as u64
    {
        return Err("Image file exceeds limit or does not exist".into());
    }
    let (w, h) = image::image_dimensions(path).map_err(|e| e.to_string())?;
    if w == 0 || h == 0 || u64::from(w) * u64::from(h) > MAX_IMAGE_PIXELS {
        return Err("Image dimensions exceed limit".into());
    }
    Ok(())
}

pub fn store_bytes(bytes: &[u8]) -> AppResult<PathBuf> {
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_BYTES {
        return Err("Invalid image size".into());
    }
    let format = image::guess_format(bytes).map_err(|e| e.to_string())?;
    let extension = format
        .extensions_str()
        .first()
        .ok_or("Unsupported image format")?;
    let path = asset_dir()?.join(format!("{}.{}", uuid::Uuid::new_v4(), extension));
    fs::write(&path, bytes).map_err(|e| e.to_string())?;
    if let Err(error) = validate_image(&path) {
        let _ = fs::remove_file(path);
        return Err(error);
    }
    Ok(path)
}

pub fn snapshot_image(source: &Path) -> AppResult<PathBuf> {
    validate_image(source)?;
    let extension = source.extension().and_then(|s| s.to_str()).unwrap_or("png");
    let target = asset_dir()?.join(format!("{}.{}", uuid::Uuid::new_v4(), extension));
    fs::copy(source, &target).map_err(|e| e.to_string())?;
    Ok(target)
}

#[tauri::command]
pub async fn store_image_asset(
    app: tauri::AppHandle,
    request: Request<'_>,
) -> AppResult<String> {
    let bytes = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        InvokeBody::Json(value) => serde_json::from_value::<Vec<u8>>(
            value.get("bytes").cloned().ok_or("Missing image bytes")?,
        )
        .map_err(|e| e.to_string())?,
    };
    log::debug!("Storing image asset: {} bytes", bytes.len());
    let path = tauri::async_runtime::spawn_blocking(move || store_bytes(&bytes))
        .await
        .map_err(|e| e.to_string())??;
    app.asset_protocol_scope()
        .allow_file(&path)
        .map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn copy_image_file(path: String, plugin_id: Option<String>) -> AppResult<()> {
    crate::services::permission_guard::require_permission(plugin_id.as_deref(), "fs.read")?;
    crate::services::permission_guard::require_permission(plugin_id.as_deref(), "clipboard.write")?;
    log::debug!("Copy image file requested");
    Ok(tauri::async_runtime::spawn_blocking(move || {
        validate_image(Path::new(&path))?;
        let image = image::open(path).map_err(|e| e.to_string())?.to_rgba8();
        let (width, height) = image.dimensions();
        arboard::Clipboard::new()
            .map_err(|e| e.to_string())?
            .set_image(arboard::ImageData {
                width: width as usize,
                height: height as usize,
                bytes: std::borrow::Cow::Owned(image.into_raw()),
            })
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??)
}

#[tauri::command]
pub async fn save_image_file(
    source: String,
    destination: String,
    plugin_id: Option<String>,
) -> AppResult<()> {
    crate::services::permission_guard::require_permission(plugin_id.as_deref(), "fs.write")?;
    crate::services::permission_guard::require_permission(plugin_id.as_deref(), "fs.read")?;
    log::debug!("Save image file requested");
    Ok(tauri::async_runtime::spawn_blocking(move || {
        validate_image(Path::new(&source))?;
        if source == destination {
            return Ok(());
        }
        fs::copy(source, destination)
            .map(|_| ())
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??)
}

/// 仅在新进程启动时回收过期导出缓存，当前运行中的钉图不会被清理。
pub fn cleanup_old_assets() {
    let Ok(dir) = asset_dir() else {
        return;
    };
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if metadata.is_file()
            && metadata
                .modified()
                .ok()
                .and_then(|t| t.elapsed().ok())
                .is_some_and(|age| age.as_secs() > 86400)
        {
            if let Err(error) = fs::remove_file(entry.path()) {
                log::debug!("Image cache cleanup failed: {error}");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_invalid_image_without_leaving_a_file() {
        assert!(store_bytes(b"not an image").is_err());
        assert!(store_bytes(&[]).is_err());
    }
    #[test]
    fn snapshot_is_independent_from_the_source() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("image.png");
        let original = include_bytes!("../../tests/fixtures/ocr.png");
        fs::write(&source, original).unwrap();
        let snapshot = snapshot_image(&source).unwrap();
        fs::write(&source, b"changed").unwrap();
        assert_eq!(fs::read(&snapshot).unwrap(), original);
        fs::remove_file(snapshot).unwrap();
    }
}
