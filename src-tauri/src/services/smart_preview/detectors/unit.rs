// @author ixxxxoooo
//! 单位与货币换算检测（复用核心 unit_convert 引擎）

use crate::services::exchange_rates;
use crate::services::smart_preview::types::SmartPreview;
use crate::services::unit_convert;

/// 检测单位与货币换算
pub fn detect(text: &str) -> Option<SmartPreview> {
    let rates = exchange_rates::cached_or_static();
    let outcome = unit_convert::convert(text, &rates)?;
    Some(SmartPreview::UnitConversion {
        from_val: outcome.from_val,
        from_unit: outcome.from_unit.to_uppercase(),
        conversions: outcome.results,
    })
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
                |p| matches!(p, SmartPreview::UnitConversion { from_unit, .. } if from_unit == "美元")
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
                    if conversions.iter().any(|c| c.contains("212 °F")))
            ),
            "100°C 应换算为 212 °F"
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
