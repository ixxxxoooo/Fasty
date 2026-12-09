// @author ixxxxoooo
//! 图片处理 API — 缩放/裁剪/旋转/转格式/水印/信息查询（对标 Sharp）

use crate::error::AppResult;
use crate::services::permission_guard::require_permission;
use serde::{Deserialize, Serialize};
use std::process::Command;

/// 图片信息
#[derive(Debug, Serialize, Deserialize)]
pub struct ImageInfo {
    /// 宽度（像素）
    pub width: u32,
    /// 高度（像素）
    pub height: u32,
    /// 格式（png / jpeg / gif / webp 等）
    pub format: String,
    /// 文件大小（字节）
    pub size: u64,
    /// 颜色模式
    pub color_type: String,
}

/// 获取图片信息
#[tauri::command]
pub async fn image_get_info(plugin_id: Option<String>, path: String) -> AppResult<ImageInfo> {
    require_permission(plugin_id.as_deref(), "image.process")?;
    tauri::async_runtime::spawn_blocking(move || {
        let metadata = std::fs::metadata(&path).map_err(|e| format!("读取文件元数据失败: {e}"))?;
        let reader = image::ImageReader::open(&path)
            .map_err(|e| format!("打开图片失败: {e}"))?
            .with_guessed_format()
            .map_err(|e| format!("检测图片格式失败: {e}"))?;

        let format = reader
            .format()
            .map(|f| format!("{:?}", f).to_lowercase())
            .unwrap_or_else(|| "unknown".into());

        let img = reader.decode().map_err(|e| format!("解码图片失败: {e}"))?;

        Ok(ImageInfo {
            width: img.width(),
            height: img.height(),
            format,
            size: metadata.len(),
            color_type: format!("{:?}", img.color()),
        })
    })
    .await
    .map_err(|e| format!("获取图片信息任务失败: {e}"))?
}

/// 缩放图片
///
/// @param input_path 输入路径
/// @param output_path 输出路径
/// @param width 目标宽度
/// @param height 目标高度
/// @param maintain_aspect 是否保持宽高比（默认 true）
#[tauri::command]
pub async fn image_resize(
    plugin_id: Option<String>,
    input_path: String,
    output_path: String,
    width: u32,
    height: u32,
    maintain_aspect: Option<bool>,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "image.process")?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        let img = image::open(&input_path).map_err(|e| format!("打开图片失败: {e}"))?;
        let resized = if maintain_aspect.unwrap_or(true) {
            img.resize(width, height, image::imageops::FilterType::Lanczos3)
        } else {
            img.resize_exact(width, height, image::imageops::FilterType::Lanczos3)
        };
        resized
            .save(&output_path)
            .map_err(|e| format!("保存图片失败: {e}"))
    })
    .await
    .map_err(|e| format!("缩放图片任务失败: {e}"))??)
}

/// 裁剪图片
///
/// @param input_path 输入路径
/// @param output_path 输出路径
/// @param x 裁剪起始 X
/// @param y 裁剪起始 Y
/// @param width 裁剪宽度
/// @param height 裁剪高度
#[tauri::command]
pub async fn image_crop(
    plugin_id: Option<String>,
    input_path: String,
    output_path: String,
    x: u32,
    y: u32,
    width: u32,
    height: u32,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "image.process")?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        let mut img = image::open(&input_path).map_err(|e| format!("打开图片失败: {e}"))?;
        let cropped = img.crop(x, y, width, height);
        cropped
            .save(&output_path)
            .map_err(|e| format!("保存裁剪图片失败: {e}"))
    })
    .await
    .map_err(|e| format!("裁剪图片任务失败: {e}"))??)
}

/// 旋转图片
///
/// @param input_path 输入路径
/// @param output_path 输出路径
/// @param degrees 旋转角度（90 / 180 / 270）
#[tauri::command]
pub async fn image_rotate(
    plugin_id: Option<String>,
    input_path: String,
    output_path: String,
    degrees: u32,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "image.process")?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        let img = image::open(&input_path).map_err(|e| format!("打开图片失败: {e}"))?;
        let rotated = match degrees {
            90 => img.rotate90(),
            180 => img.rotate180(),
            270 => img.rotate270(),
            _ => return Err(format!("不支持的旋转角度: {degrees}，仅支持 90/180/270")),
        };
        rotated
            .save(&output_path)
            .map_err(|e| format!("保存旋转图片失败: {e}"))
    })
    .await
    .map_err(|e| format!("旋转图片任务失败: {e}"))??)
}

/// 翻转图片
///
/// @param input_path 输入路径
/// @param output_path 输出路径
/// @param horizontal 水平翻转（true）还是垂直翻转（false）
#[tauri::command]
pub async fn image_flip(
    plugin_id: Option<String>,
    input_path: String,
    output_path: String,
    horizontal: bool,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "image.process")?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        let img = image::open(&input_path).map_err(|e| format!("打开图片失败: {e}"))?;
        let flipped = if horizontal {
            img.fliph()
        } else {
            img.flipv()
        };
        flipped
            .save(&output_path)
            .map_err(|e| format!("保存翻转图片失败: {e}"))
    })
    .await
    .map_err(|e| format!("翻转图片任务失败: {e}"))??)
}

/// 转换图片格式（通过扩展名自动判断）
///
/// @param input_path 输入路径
/// @param output_path 输出路径（扩展名决定格式：.png / .jpg / .webp / .gif / .bmp）
/// @param quality JPEG 质量 0-100（仅 JPEG 有效，默认 85）
#[tauri::command]
pub async fn image_convert(
    plugin_id: Option<String>,
    input_path: String,
    output_path: String,
    quality: Option<u8>,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "image.process")?;
    tauri::async_runtime::spawn_blocking(move || {
        let img = image::open(&input_path).map_err(|e| format!("打开图片失败: {e}"))?;

        let ext = std::path::Path::new(&output_path)
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("png")
            .to_lowercase();

        match ext.as_str() {
            "jpg" | "jpeg" => {
                let q = quality.unwrap_or(85);
                let file = std::fs::File::create(&output_path)
                    .map_err(|e| format!("创建文件失败: {e}"))?;
                let mut encoder = image::codecs::jpeg::JpegEncoder::new_with_quality(file, q);
                encoder
                    .encode_image(&img)
                    .map_err(|e| format!("JPEG 编码失败: {e}"))?;
            }
            _ => {
                img.save(&output_path)
                    .map_err(|e| format!("保存图片失败: {e}"))?;
            }
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("转换图片任务失败: {e}"))?
}

/// 添加文字水印（使用 macOS sips + 自定义脚本）
///
/// @param input_path 输入路径
/// @param output_path 输出路径
/// @param text 水印文本
/// @param position 位置: top-left / top-right / bottom-left / bottom-right / center
/// @param opacity 透明度 0.0-1.0（默认 0.5）
#[tauri::command]
pub async fn image_watermark(
    plugin_id: Option<String>,
    input_path: String,
    output_path: String,
    text: String,
    position: Option<String>,
    opacity: Option<f64>,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "image.process")?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        let pos = position.unwrap_or_else(|| "bottom-right".into());
        let alpha = opacity.unwrap_or(0.5);

        // 使用 Python/PIL 或 macOS sips + ImageMagick
        // 最简方案：复制原图 + 用 convert（如已安装）或 sips
        // 先复制文件，确保输出路径存在
        std::fs::copy(&input_path, &output_path)
            .map_err(|e| format!("复制图片失败: {e}"))?;

        // 尝试使用 macOS 自带的 sips（不支持水印，降级提示）
        // 改用 Python + Pillow（macOS 自带 python3）
        let script = format!(
            r#"
import subprocess, sys
try:
    from PIL import Image, ImageDraw, ImageFont
    img = Image.open("{input}")
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("/System/Library/Fonts/PingFang.ttc", 24)
    except:
        font = ImageFont.load_default()
    bbox = draw.textbbox((0, 0), "{text}", font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    w, h = img.size
    pos = "{pos}"
    margin = 20
    if pos == "top-left": x, y = margin, margin
    elif pos == "top-right": x, y = w - tw - margin, margin
    elif pos == "bottom-left": x, y = margin, h - th - margin
    elif pos == "center": x, y = (w - tw) // 2, (h - th) // 2
    else: x, y = w - tw - margin, h - th - margin
    alpha_val = int({alpha} * 255)
    draw.text((x, y), "{text}", fill=(255, 255, 255, alpha_val), font=font)
    img.save("{output}")
except ImportError:
    import shutil
    shutil.copy2("{input}", "{output}")
    sys.exit(0)
"#,
            input = input_path.replace("\"", "\\\""),
            output = output_path.replace("\"", "\\\""),
            text = text.replace("\"", "\\\""),
            pos = pos,
            alpha = alpha,
        );

        let output = Command::new("python3")
            .arg("-c")
            .arg(&script)
            .output()
            .map_err(|e| format!("水印处理失败: {e}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("水印处理失败: {stderr}"));
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("水印任务失败: {e}"))??)
}

/// 调整图片亮度/对比度
///
/// @param input_path 输入路径
/// @param output_path 输出路径
/// @param brightness 亮度调整 -100 到 100（0 不变）
/// @param contrast 对比度调整 -100 到 100（0 不变）
#[tauri::command]
pub async fn image_adjust(
    plugin_id: Option<String>,
    input_path: String,
    output_path: String,
    brightness: Option<i32>,
    contrast: Option<f32>,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "image.process")?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        let img = image::open(&input_path).map_err(|e| format!("打开图片失败: {e}"))?;
        let mut result = img;

        if let Some(b) = brightness {
            result = image::DynamicImage::ImageRgba8(
                image::imageops::brighten(&result, b),
            );
        }
        if let Some(c) = contrast {
            result = image::DynamicImage::ImageRgba8(
                image::imageops::contrast(&result, c),
            );
        }

        result
            .save(&output_path)
            .map_err(|e| format!("保存图片失败: {e}"))
    })
    .await
    .map_err(|e| format!("调整图片任务失败: {e}"))??)
}

/// 模糊图片
///
/// @param input_path 输入路径
/// @param output_path 输出路径
/// @param sigma 模糊半径
#[tauri::command]
pub async fn image_blur(
    plugin_id: Option<String>,
    input_path: String,
    output_path: String,
    sigma: f32,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "image.process")?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        let img = image::open(&input_path).map_err(|e| format!("打开图片失败: {e}"))?;
        let blurred = img.blur(sigma);
        blurred
            .save(&output_path)
            .map_err(|e| format!("保存模糊图片失败: {e}"))
    })
    .await
    .map_err(|e| format!("模糊图片任务失败: {e}"))??)
}

/// 灰度化图片
#[tauri::command]
pub async fn image_grayscale(
    plugin_id: Option<String>,
    input_path: String,
    output_path: String,
) -> AppResult<()> {
    require_permission(plugin_id.as_deref(), "image.process")?;
    Ok(tauri::async_runtime::spawn_blocking(move || {
        let img = image::open(&input_path).map_err(|e| format!("打开图片失败: {e}"))?;
        let gray = img.grayscale();
        gray.save(&output_path)
            .map_err(|e| format!("保存灰度图片失败: {e}"))
    })
    .await
    .map_err(|e| format!("灰度化任务失败: {e}"))??)
}
