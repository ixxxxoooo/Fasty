// @author ixxxxoooo
//! 颜色检测与转换

use crate::services::smart_preview::regex::{RE_HEX_COLOR, RE_HSL_COLOR, RE_RGB_COLOR};
use crate::services::smart_preview::types::SmartPreview;

/// 检测颜色（#hex / rgb() / hsl()）
pub fn detect(text: &str) -> Option<SmartPreview> {
    if RE_HEX_COLOR.is_match(text) {
        let hex = normalize_hex(text);
        let rgb = hex_to_rgb_string(&hex);
        return Some(SmartPreview::Color {
            value: text.to_string(),
            hex,
            rgb,
        });
    }

    if let Some(caps) = RE_RGB_COLOR.captures(text) {
        let r: u8 = caps[1].parse().unwrap_or(0);
        let g: u8 = caps[2].parse().unwrap_or(0);
        let b: u8 = caps[3].parse().unwrap_or(0);
        let hex = format!("#{:02x}{:02x}{:02x}", r, g, b);
        let rgb = format!("rgb({}, {}, {})", r, g, b);
        return Some(SmartPreview::Color {
            value: text.to_string(),
            hex,
            rgb,
        });
    }

    if let Some(caps) = RE_HSL_COLOR.captures(text) {
        let h: u16 = caps[1].parse().unwrap_or(0) % 360;
        let s: u8 = caps[2].parse().unwrap_or(0);
        let l: u8 = caps[3].parse().unwrap_or(0);
        let (r, g, b) = hsl_to_rgb(h, s, l);
        let hex = format!("#{:02x}{:02x}{:02x}", r, g, b);
        let rgb = format!("rgb({}, {}, {})", r, g, b);
        return Some(SmartPreview::Color {
            value: text.to_string(),
            hex,
            rgb,
        });
    }

    None
}

/// 标准化 hex 颜色（#RGB → #RRGGBB）
fn normalize_hex(hex: &str) -> String {
    let hex = hex.trim_start_matches('#');
    if hex.len() == 3 {
        let chars: Vec<char> = hex.chars().collect();
        format!(
            "#{0}{0}{1}{1}{2}{2}",
            chars[0], chars[1], chars[2]
        )
    } else {
        format!("#{}", &hex[..6.min(hex.len())])
    }
}

/// 十六进制转 rgb 字符串
fn hex_to_rgb_string(hex: &str) -> String {
    let hex = hex.trim_start_matches('#');
    if hex.len() >= 6 {
        let r = u8::from_str_radix(&hex[0..2], 16).unwrap_or(0);
        let g = u8::from_str_radix(&hex[2..4], 16).unwrap_or(0);
        let b = u8::from_str_radix(&hex[4..6], 16).unwrap_or(0);
        format!("rgb({}, {}, {})", r, g, b)
    } else {
        "rgb(0, 0, 0)".to_string()
    }
}

/// HSL 颜色转 RGB（h: 0-359, s: 0-100, l: 0-100）
fn hsl_to_rgb(h: u16, s: u8, l: u8) -> (u8, u8, u8) {
    let s = (s as f64) / 100.0;
    let l = (l as f64) / 100.0;
    let c = (1.0 - (2.0 * l - 1.0).abs()) * s;
    let x = c * (1.0 - (((h as f64) / 60.0) % 2.0 - 1.0).abs());
    let m = l - c / 2.0;

    let (r, g, b) = match h {
        0..=59 => (c, x, 0.0),
        60..=119 => (x, c, 0.0),
        120..=179 => (0.0, c, x),
        180..=239 => (0.0, x, c),
        240..=299 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };

    (
        ((r + m) * 255.0).round() as u8,
        ((g + m) * 255.0).round() as u8,
        ((b + m) * 255.0).round() as u8,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::smart_preview::detect;

    #[test]
    fn test_detect_hex_color() {
        let previews = detect("#ff6600");
        assert!(previews
            .iter()
            .any(|p| matches!(p, SmartPreview::Color { .. })));
    }

    #[test]
    fn test_detect_color_rgb() {
        let previews = detect("rgb(255, 128, 0)");
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::Color { hex, .. } if hex == "#ff8000")
            ),
            "rgb(255,128,0) 应转为 #ff8000"
        );
    }

    #[test]
    fn test_detect_color_hsl() {
        let previews = detect("hsl(30, 100%, 50%)");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::Color { .. })),
            "hsl() 颜色应被识别"
        );
    }

    #[test]
    fn test_detect_color_short_hex() {
        // #RGB 三位缩写应展开为 #RRGGBB
        let previews = detect("#f60");
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::Color { hex, .. } if hex == "#ff6600")
            ),
            "#f60 应展开为 #ff6600"
        );
    }

    #[test]
    fn test_detect_color_hsl_converts_hex() {
        // hsl(30, 100%, 50%) 应转换为 #ff8000
        let previews = detect("hsl(30, 100%, 50%)");
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::Color { hex, .. } if hex == "#ff8000")
            ),
            "hsl(30,100%,50%) 应转换为 #ff8000"
        );
    }
}
