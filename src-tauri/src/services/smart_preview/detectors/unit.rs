// @author ixxxxoooo
//! 单位与货币换算检测

use crate::services::smart_preview::regex::RE_UNIT_CONVERT;
use crate::services::smart_preview::types::SmartPreview;

/// 检测单位与货币换算
pub fn detect(text: &str) -> Option<SmartPreview> {
    let caps = RE_UNIT_CONVERT.captures(text.trim())?;

    let symbol = caps.get(1).map(|m| m.as_str()).unwrap_or("");
    let val_str = caps.get(2)?.as_str();
    let unit_str = caps
        .get(3)
        .map(|m| m.as_str().to_lowercase())
        .unwrap_or_default();

    let val: f64 = val_str.parse().ok()?;
    let mut conversions = Vec::new();

    // 货币处理
    let currency_type = if symbol == "$" || unit_str == "usd" {
        "USD"
    } else if symbol == "¥" || unit_str == "cny" {
        "CNY"
    } else if symbol == "€" || unit_str == "eur" {
        "EUR"
    } else if symbol == "£" || unit_str == "gbp" {
        "GBP"
    } else {
        ""
    };

    if !currency_type.is_empty() {
        match currency_type {
            "USD" => {
                conversions.push(format!("≈ ¥{:.2} CNY", val * 7.23));
                conversions.push(format!("≈ €{:.2} EUR", val * 0.92));
            }
            "CNY" => {
                conversions.push(format!("≈ ${:.2} USD", val / 7.23));
                conversions.push(format!("≈ €{:.2} EUR", val / 7.85));
            }
            "EUR" => {
                conversions.push(format!("≈ ¥{:.2} CNY", val * 7.85));
                conversions.push(format!("≈ ${:.2} USD", val * 1.08));
            }
            _ => {}
        }
        if !conversions.is_empty() {
            return Some(SmartPreview::UnitConversion {
                from_val: val,
                from_unit: currency_type.to_string(),
                conversions,
            });
        }
    }

    // 存储容量与度量换算
    match unit_str.as_str() {
        "mb" => {
            conversions.push(format!("{:.2} GB", val / 1024.0));
            conversions.push(format!("{:.0} KB", val * 1024.0));
        }
        "gb" => {
            conversions.push(format!("{:.2} TB", val / 1024.0));
            conversions.push(format!("{:.0} MB", val * 1024.0));
        }
        "tb" => {
            conversions.push(format!("{:.0} GB", val * 1024.0));
        }
        "kg" => {
            conversions.push(format!("{:.2} 磅 (lb)", val * 2.20462));
            conversions.push(format!("{:.0} 克 (g)", val * 1000.0));
        }
        "lb" => {
            conversions.push(format!("{:.2} 千克 (kg)", val / 2.20462));
        }
        "°c" | "c" => {
            conversions.push(format!("{:.1} °F", val * 1.8 + 32.0));
        }
        "°f" | "f" => {
            conversions.push(format!("{:.1} °C", (val - 32.0) / 1.8));
        }
        "km" => {
            conversions.push(format!("{:.2} 英里 (mi)", val * 0.621371));
            conversions.push(format!("{:.0} 米 (m)", val * 1000.0));
        }
        _ => {}
    }

    if !conversions.is_empty() {
        Some(SmartPreview::UnitConversion {
            from_val: val,
            from_unit: unit_str.to_uppercase(),
            conversions,
        })
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::smart_preview::detect;

    #[test]
    fn test_detect_unit_conversion() {
        let previews = detect("1024MB");
        assert!(previews
            .iter()
            .any(|p| matches!(p, SmartPreview::UnitConversion { .. })));
    }

    #[test]
    fn test_detect_unit_usd() {
        let previews = detect("$100");
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::UnitConversion { from_unit, .. } if from_unit == "USD")
            ),
            "美元符号应触发货币换算"
        );
    }

    #[test]
    fn test_detect_unit_celsius() {
        let previews = detect("100°C");
        assert!(
            previews.iter().any(
                |p| matches!(p, SmartPreview::UnitConversion { conversions, .. }
                    if conversions.iter().any(|c| c.contains("212.0 °F")))
            ),
            "100°C 应换算为 212.0°F"
        );
    }

    #[test]
    fn test_detect_unit_km() {
        let previews = detect("10km");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::UnitConversion { .. })),
            "10km 应触发距离换算"
        );
    }
}
