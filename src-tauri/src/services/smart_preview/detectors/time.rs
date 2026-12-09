// @author ixxxxoooo
//! 时间戳检测与相对时间计算

use crate::services::smart_preview::types::SmartPreview;
use chrono::{DateTime, Local, TimeZone};

/// 秒/毫秒时间戳的分界值：绝对值低于该值按秒处理（与前端 utils/time.ts 保持一致）
const TIMESTAMP_MILLIS_BOUND: i64 = 1_000_000_000_000;

/// 有效时间戳范围（秒）：1900-01-01 ~ 2200-12-31（UTC）
/// 覆盖负数（1970 前）与更早/更晚年份，同时排除明显非时间戳的数字
const TIMESTAMP_MIN_SECS: i64 = -2_208_988_800;
const TIMESTAMP_MAX_SECS: i64 = 7_289_620_799;

/// 时间戳最小绝对值（秒级）：低于该值视为普通数字而非时间戳，避免误判（如 999、短数字）
const TIMESTAMP_MIN_ABS: i64 = 1_000_000;

/// 检测时间戳（秒级 / 毫秒级 / 负数），与前端 utils/time.ts 解析规则对齐
pub fn detect(text: &str) -> Option<SmartPreview> {
    let trimmed = text.trim();
    let num: i64 = trimmed.parse().ok()?;

    // 绝对值太小（如 999）不是时间戳，避免把普通数字误判
    if num.unsigned_abs() < TIMESTAMP_MIN_ABS as u64 {
        return None;
    }

    // 绝对值 >= 1e12 视为毫秒（约 2001-09 后），否则按秒处理（含负数）
    let ts_secs = if num.unsigned_abs() >= TIMESTAMP_MILLIS_BOUND as u64 {
        num / 1000
    } else {
        num
    };

    if !(TIMESTAMP_MIN_SECS..=TIMESTAMP_MAX_SECS).contains(&ts_secs) {
        return None;
    }

    let dt: DateTime<Local> = Local.timestamp_opt(ts_secs, 0).single()?;
    let formatted = dt.format("%Y-%m-%d %H:%M:%S").to_string();
    let relative = relative_time(ts_secs);

    Some(SmartPreview::Timestamp {
        original: trimmed.to_string(),
        formatted,
        relative,
    })
}

/// 计算相对时间描述
fn relative_time(ts_secs: i64) -> String {
    let now = Local::now().timestamp();
    let diff = now - ts_secs;

    if diff < 0 {
        let abs_diff = -diff;
        if abs_diff < 60 {
            return format!("{}秒后", abs_diff);
        } else if abs_diff < 3600 {
            return format!("{}分钟后", abs_diff / 60);
        } else if abs_diff < 86400 {
            return format!("{}小时后", abs_diff / 3600);
        } else {
            return format!("{}天后", abs_diff / 86400);
        }
    }

    if diff < 60 {
        format!("{}秒前", diff)
    } else if diff < 3600 {
        format!("{}分钟前", diff / 60)
    } else if diff < 86400 {
        format!("{}小时前", diff / 3600)
    } else if diff < 2592000 {
        format!("{}天前", diff / 86400)
    } else if diff < 31536000 {
        format!("{}个月前", diff / 2592000)
    } else {
        format!("{}年前", diff / 31536000)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::smart_preview::detect;

    #[test]
    fn test_detect_timestamp_seconds() {
        let previews = detect("1725609600");
        assert!(previews
            .iter()
            .any(|p| matches!(p, SmartPreview::Timestamp { .. })));
    }

    #[test]
    fn test_detect_timestamp_millis() {
        // 13 位毫秒时间戳
        let previews = detect("1725609600000");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "应识别为毫秒时间戳"
        );
    }

    #[test]
    fn test_timestamp_future() {
        // 2030 年的合法秒级时间戳（约 1897523123，在检测范围 < 4_102_444_800 内）
        let previews = detect("1897523123");
        assert!(
            previews.iter().any(|p| match p {
                SmartPreview::Timestamp { relative, .. } => relative.contains("后"),
                _ => false,
            }),
            "未来时间戳的相对时间应含'后'"
        );
    }

    #[test]
    fn test_detect_timestamp_negative() {
        // 负数秒级时间戳（1970 前），绝对值足够大
        let previews = detect("-2208988800");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "负数时间戳（1900 年）应被识别"
        );
    }

    #[test]
    fn test_detect_timestamp_early_year() {
        // 1940 年附近的秒级时间戳（10 位，约 9.4e8，绝对值 >= 1e9）
        let previews = detect("-946771200");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "较早年份的秒级时间戳应被识别"
        );
    }

    #[test]
    fn test_detect_timestamp_late_year() {
        // 2130 年附近的毫秒级时间戳（13 位）
        let previews = detect("5050000000000");
        assert!(
            previews
                .iter()
                .any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "较晚年份的毫秒级时间戳应被识别"
        );
    }

    #[test]
    fn test_detect_timestamp_out_of_range() {
        // 超出 1900~2200 范围的大数字不应识别为时间戳（如手机号 13800138000 → 2408 年）
        let previews = detect("13800138000");
        assert!(
            !previews
                .iter()
                .any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "超出合理范围的大数字不应识别为时间戳"
        );
    }

    #[test]
    fn test_detect_timestamp_too_small() {
        // 过小的数字（如 999）不应识别为时间戳，兜底为 PlainText
        let previews = detect("999");
        assert!(
            !previews
                .iter()
                .any(|p| matches!(p, SmartPreview::Timestamp { .. })),
            "过小的数字不应识别为时间戳"
        );
    }
}
