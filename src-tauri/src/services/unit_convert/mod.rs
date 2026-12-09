// @author ixxxxoooo
//! 单位 / 温度 / 货币换算（含市制单位与中文语法）
//!
//! 支持：
//! - 中文/英文/符号自然语言（`100美元等于多少人民币`、`1米等于多少厘米`、`100 usd to cny`）
//! - `<数值><单位>` 推断同类别换算
//! - 分类目录与「整类全部单位」换算（供插件 UI）
//! - 市制单位：里 / 丈 / 尺 / 寸 / 斤 / 两 / 钱 / 担 / 亩 / 顷

use std::collections::HashMap;

mod data;
pub use data::*;

// ─────────────────────────── 整类换算（供插件 UI） ───────────────────────────

#[derive(Debug, Clone, serde::Serialize)]
pub struct ConvertItem {
    pub unit: String,
    pub name_zh: String,
    pub name_en: String,
    pub symbol: String,
    pub value: f64,
    pub text: String,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct ConvertAllResult {
    pub items: Vec<ConvertItem>,
    /// 汇率更新时间（Unix 秒），非货币为空
    pub updated_at: Option<u64>,
    /// 是否为实时汇率
    pub live: bool,
}

/// 分类内「一个值 → 全部单位」换算
pub fn convert_all(
    category: &str,
    from: &str,
    value: f64,
    rates: &HashMap<String, f64>,
    live: bool,
    updated_at: Option<u64>,
) -> Option<ConvertAllResult> {
    let cat = CATEGORY_ORDER
        .iter()
        .copied()
        .find(|c| c.id() == category)?;

    if cat == Category::Currency {
        let from_spec = currency_alias(from)?;
        let from_rate = rate_of(rates, from_spec.code);
        if from_rate <= 0.0 {
            return None;
        }
        let items = CURRENCIES
            .iter()
            .map(|c| {
                let v = value * rate_of(rates, c.code) / from_rate;
                ConvertItem {
                    unit: c.code.to_string(),
                    name_zh: c.zh.to_string(),
                    name_en: c.en.to_string(),
                    symbol: c.symbol.to_string(),
                    value: v,
                    text: format!("{v:.2}"),
                }
            })
            .collect();
        return Some(ConvertAllResult {
            items,
            updated_at,
            live,
        });
    }

    if cat == Category::Temperature {
        let from_key = from.to_lowercase();
        let celsius = to_celsius(value, &from_key)?;
        let items = [
            ("c", "摄氏度", "Celsius", "°C"),
            ("f", "华氏度", "Fahrenheit", "°F"),
            ("k", "开尔文", "Kelvin", "K"),
        ]
        .into_iter()
        .map(|(id, zh, en, sym)| {
            let v = from_celsius(celsius, id).unwrap_or(f64::NAN);
            ConvertItem {
                unit: id.to_string(),
                name_zh: zh.to_string(),
                name_en: en.to_string(),
                symbol: sym.to_string(),
                value: v,
                text: fmt_unit(v),
            }
        })
        .collect();
        return Some(ConvertAllResult {
            items,
            updated_at: None,
            live: true,
        });
    }

    // 优先按目录 id 命中，再回退别名（避免仅依赖别名表）
    let from_lower = from.to_lowercase();
    let from_spec = UNITS
        .iter()
        .find(|s| s.category == cat && s.id == from)
        .or_else(|| {
            UNITS
                .iter()
                .find(|s| s.category == cat && s.id == from_lower)
        })
        .or_else(|| {
            let alias = unit_alias_map();
            let id = *alias.get(&from_lower)?;
            UNITS.iter().find(|s| s.category == cat && s.id == id)
        })?;
    let base = value * from_spec.factor;

    let items = UNITS
        .iter()
        .filter(|s| s.category == cat)
        .map(|s| {
            let v = base / s.factor;
            ConvertItem {
                unit: s.id.to_string(),
                name_zh: s.zh.to_string(),
                name_en: s.en.to_string(),
                symbol: s.symbol.to_string(),
                value: v,
                text: fmt_unit(v),
            }
        })
        .collect();

    Some(ConvertAllResult {
        items,
        updated_at: None,
        live: true,
    })
}

// ─────────────────────────── 自然语言即时答案 ───────────────────────────

#[derive(Debug, Clone, serde::Serialize)]
pub struct ConvertOutcome {
    pub input: String,
    pub from_val: f64,
    pub from_unit: String,
    pub results: Vec<String>,
}

struct Parsed {
    value: f64,
    from: Option<String>,
    to: Option<String>,
}

/// 从左侧片段解析「数值 + 单位（可选货币符号）」
fn parse_left(left: &str) -> Option<(f64, Option<String>)> {
    let mut s = left.trim();
    let mut symbol: Option<String> = None;
    if let Some(first) = s.chars().next() {
        if matches!(first, '$' | '¥' | '€' | '£' | '₩' | '₹' | '₽') {
            symbol = Some(first.to_string());
            s = s[first.len_utf8()..].trim_start();
        }
    }

    let mut num = String::new();
    for c in s.chars() {
        if c.is_ascii_digit() || c == '.' || c == ',' {
            num.push(c);
        } else {
            break;
        }
    }
    let num = num.replace(',', "");
    if num.is_empty() || num == "." {
        return None;
    }
    let value: f64 = num.parse().ok()?;
    if !value.is_finite() {
        return None;
    }
    let rest = s[num.len()..].trim().to_lowercase();
    let unit = if rest.is_empty() { symbol } else { Some(rest) };
    Some((value, unit))
}

/// 中文/英文分隔词（按长度优先匹配）
const SEPARATORS: [&str; 19] = [
    "等于多少",
    "等于几",
    "是多少",
    "是几",
    "换算成",
    "换算为",
    "换为",
    "换成",
    "转成",
    "转为",
    "折合",
    "等于",
    "换",
    "转",
    "=",
    "→",
    "->",
    " to ",
    " in ",
];

fn parse(query: &str) -> Option<Parsed> {
    let q = query.trim();
    if q.is_empty() {
        return None;
    }
    let lower = q.to_lowercase();

    for sep in SEPARATORS {
        if let Some(idx) = lower.find(sep) {
            let left = &q[..idx];
            let right = &q[idx + sep.len()..];
            let (value, from) = parse_left(left)?;
            let to = right.trim().to_lowercase();
            if to.is_empty() {
                return None;
            }
            return Some(Parsed {
                value,
                from,
                to: Some(to),
            });
        }
    }

    // 无分隔词：`100美元人民币` — 仅当整段不是已知单位时，才拆成「源单位 + 目标单位」
    let (value, from) = parse_left(q)?;
    if let Some(from_token) = from.as_deref() {
        if from_token.chars().any(|c| c.is_ascii_digit()) {
            return None;
        }
        let aliases = unit_alias_map();
        let whole_known = aliases.contains_key(from_token) || currency_alias(from_token).is_some();
        if !whole_known {
            for cut in from_token
                .char_indices()
                .map(|(i, _)| i)
                .chain(std::iter::once(from_token.len()))
            {
                if cut == 0 {
                    continue;
                }
                let head = &from_token[..cut];
                let tail = &from_token[cut..];
                if tail.is_empty() {
                    continue;
                }
                let head_ok = aliases.contains_key(head) || currency_alias(head).is_some();
                let tail_ok = aliases.contains_key(tail) || currency_alias(tail).is_some();
                if head_ok && tail_ok {
                    return Some(Parsed {
                        value,
                        from: Some(head.to_string()),
                        to: Some(tail.to_string()),
                    });
                }
            }
        }
    }
    Some(Parsed {
        value,
        from,
        to: None,
    })
}

/// 简易数值格式化：保留最多 `decimals` 位，去除多余 0
fn fmt(value: f64, decimals: usize) -> String {
    if !value.is_finite() {
        return "—".into();
    }
    let mut s = format!("{value:.decimals$}");
    if s.contains('.') {
        while s.ends_with('0') {
            s.pop();
        }
        if s.ends_with('.') {
            s.pop();
        }
    }
    s
}

fn fmt_unit(value: f64) -> String {
    if !value.is_finite() {
        return "—".into();
    }
    let abs = value.abs();
    if abs != 0.0 && (abs < 0.0001 || abs >= 1e12) {
        format!("{value:.4e}")
    } else {
        fmt(value, 6)
    }
}

/// 温度换算到摄氏度（单位大小写不敏感）
fn to_celsius(value: f64, unit: &str) -> Option<f64> {
    let u = unit.to_lowercase();
    match u.as_str() {
        "c" | "°c" | "摄氏度" | "celsius" => Some(value),
        "f" | "°f" | "华氏度" | "fahrenheit" => Some((value - 32.0) * 5.0 / 9.0),
        "k" | "开尔文" | "kelvin" => Some(value - 273.15),
        _ => None,
    }
}

/// 摄氏度换算到目标温度单位（单位大小写不敏感）
fn from_celsius(celsius: f64, unit: &str) -> Option<f64> {
    let u = unit.to_lowercase();
    match u.as_str() {
        "c" | "°c" => Some(celsius),
        "f" | "°f" => Some(celsius * 9.0 / 5.0 + 32.0),
        "k" => Some(celsius + 273.15),
        _ => None,
    }
}

fn temp_label(unit: &str) -> &'static str {
    match unit {
        "c" | "°c" | "摄氏度" => "°C",
        "f" | "°f" | "华氏度" => "°F",
        "k" | "开尔文" => "K",
        _ => "°C",
    }
}

fn temp_key(unit: &str) -> &'static str {
    match unit {
        "c" | "°c" | "摄氏度" => "c",
        "f" | "°f" | "华氏度" => "f",
        "k" | "开尔文" => "k",
        _ => "",
    }
}

/// 无显式目标时的默认对照单位（中文友好：如 kg↔斤、m²↔亩）
fn counterpart(category: Category, from: &str) -> &'static str {
    match category {
        Category::Length => match from {
            "km" => "li",
            "li" => "km",
            "m" => "chi",
            "chi" => "m",
            "cm" => "cun",
            "cun" => "cm",
            "zhang" => "m",
            "mi" => "km",
            "ft" => "m",
            "in" => "cm",
            "yd" => "m",
            "nmi" => "km",
            _ => "m",
        },
        Category::Mass => match from {
            "kg" => "jin",
            "jin" => "kg",
            "g" => "liang",
            "liang" => "g",
            "qian" => "g",
            "dan" => "kg",
            "t" => "jin",
            "lb" => "kg",
            "oz" => "g",
            "st" => "kg",
            _ => "kg",
        },
        Category::Area => match from {
            "m2" => "ft2",
            "km2" => "mu",
            "mu" => "m2",
            "ha" => "mu",
            "qing" => "m2",
            "ft2" => "m2",
            "acre" => "m2",
            _ => "m2",
        },
        Category::Volume => match from {
            "l" => "usgal",
            "ml" => "l",
            "m3" => "l",
            "usgal" => "l",
            "ukgal" => "l",
            "qt" => "l",
            "pt" => "l",
            "cup" => "ml",
            _ => "l",
        },
        Category::Speed => match from {
            "kmh" => "mph",
            "mph" => "kmh",
            "mps" => "kmh",
            "kn" => "kmh",
            _ => "kmh",
        },
        Category::Data => match from {
            "mb" => "gb",
            "gb" => "mb",
            "kb" => "mb",
            "tb" => "gb",
            "b" => "kb",
            _ => "mb",
        },
        Category::Time => match from {
            "h" => "min",
            "min" => "h",
            "s" => "min",
            "d" => "h",
            "ms" => "s",
            "week" => "d",
            "year" => "d",
            _ => "min",
        },
        _ => "m",
    }
}

/// 解析源单位：返回 (is_currency, canonical, display)
enum Resolved {
    Currency(&'static CurrencySpec),
    Unit(&'static UnitSpec),
    Temp(&'static str),
}

fn resolve(token: &str) -> Option<Resolved> {
    let t = token.trim().to_lowercase();
    if let Some(c) = currency_alias(&t) {
        return Some(Resolved::Currency(c));
    }
    match t.as_str() {
        "c" | "°c" | "摄氏度" => return Some(Resolved::Temp("c")),
        "f" | "°f" | "华氏度" => return Some(Resolved::Temp("f")),
        "k" | "开尔文" => return Some(Resolved::Temp("k")),
        _ => {}
    }
    let alias = unit_alias_map();
    let id = alias.get(&t).copied()?;
    UNITS.iter().find(|s| s.id == id).map(Resolved::Unit)
}

/// 自然语言换算（即时答案）
pub fn convert(query: &str, rates: &HashMap<String, f64>) -> Option<ConvertOutcome> {
    let parsed = parse(query)?;
    let from_token = parsed.from.as_deref()?;
    let resolved = resolve(from_token)?;
    let input = query.trim().to_string();

    // 货币
    if let Resolved::Currency(from_spec) = resolved {
        let to_spec = match parsed.to.as_deref().and_then(|t| resolve(t)) {
            Some(Resolved::Currency(c)) => c,
            None if parsed.to.is_none() => {
                if from_spec.code == "CNY" {
                    currency_alias("usd")?
                } else {
                    currency_alias("cny")?
                }
            }
            _ => return None,
        };
        let from_rate = rate_of(rates, from_spec.code);
        if from_rate <= 0.0 {
            return None;
        }
        let v = parsed.value * rate_of(rates, to_spec.code) / from_rate;
        let mut results = vec![format!("{:.2} {}", v, to_spec.zh)];
        if parsed.to.is_none() {
            let extra = if from_spec.code == "CNY" {
                "eur"
            } else {
                "eur"
            };
            if let Some(e) = currency_alias(extra) {
                let ev = parsed.value * rate_of(rates, e.code) / from_rate;
                results.push(format!("{:.2} {}", ev, e.zh));
            }
        }
        return Some(ConvertOutcome {
            input,
            from_val: parsed.value,
            from_unit: from_spec.zh.to_string(),
            results,
        });
    }

    // 温度
    if let Resolved::Temp(from_key) = resolved {
        let celsius = to_celsius(parsed.value, from_key)?;
        if let Some(to_token) = parsed.to.as_deref() {
            let key = temp_key(to_token);
            if key.is_empty() {
                return None;
            }
            let v = from_celsius(celsius, key)?;
            return Some(ConvertOutcome {
                input,
                from_val: parsed.value,
                from_unit: temp_label(from_key).to_string(),
                results: vec![format!("{} {}", fmt(v, 1), temp_label(to_token))],
            });
        }
        let results = [("f", "°F"), ("c", "°C"), ("k", "K")]
            .into_iter()
            .filter(|(k, _)| *k != from_key)
            .filter_map(|(k, label)| {
                from_celsius(celsius, k).map(|v| format!("{} {}", fmt(v, 1), label))
            })
            .collect();
        return Some(ConvertOutcome {
            input,
            from_val: parsed.value,
            from_unit: temp_label(from_key).to_string(),
            results,
        });
    }

    // 普通单位
    if let Resolved::Unit(from_spec) = resolved {
        let to_spec = if let Some(to_token) = parsed.to.as_deref() {
            match resolve(to_token) {
                Some(Resolved::Unit(u)) if u.category == from_spec.category => u,
                Some(Resolved::Temp(_)) if from_spec.category == Category::Temperature => {
                    return None
                }
                _ => return None,
            }
        } else {
            // 无目标：取同类默认对照单位（中文友好）
            let target = counterpart(from_spec.category, from_spec.id);
            let to_spec = UNITS
                .iter()
                .find(|s| s.id == target && s.category == from_spec.category)?;
            let base = parsed.value * from_spec.factor;
            let v = base / to_spec.factor;
            return Some(ConvertOutcome {
                input,
                from_val: parsed.value,
                from_unit: from_spec.zh.to_string(),
                results: vec![format!("{} {}", fmt_unit(v), to_spec.zh)],
            });
        };

        let base = parsed.value * from_spec.factor;
        let v = base / to_spec.factor;
        return Some(ConvertOutcome {
            input,
            from_val: parsed.value,
            from_unit: from_spec.zh.to_string(),
            results: vec![format!("{} {}", fmt_unit(v), to_spec.zh)],
        });
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cn_market_length() {
        let out = convert("1米等于多少厘米", &static_rates()).unwrap();
        assert_eq!(out.results[0], "100 厘米");
        let out = convert("1里等于多少米", &static_rates()).unwrap();
        assert_eq!(out.results[0], "500 米");
    }

    #[test]
    fn test_cn_market_mass() {
        let out = convert("100斤是多少公斤", &static_rates()).unwrap();
        assert_eq!(out.results[0], "50 千克");
        let out = convert("1亩等于多少平方米", &static_rates()).unwrap();
        assert!(out.results[0].starts_with("666.66"));
    }

    #[test]
    fn test_cn_currency() {
        let out = convert("100美元等于多少人民币", &static_rates()).unwrap();
        assert_eq!(out.results[0], "723.00 人民币");
        assert_eq!(out.from_unit, "美元");
    }

    #[test]
    fn test_cn_temperature() {
        let out = convert("100华氏度是多少摄氏度", &static_rates()).unwrap();
        assert_eq!(out.results[0], "37.8 °C");
    }

    #[test]
    fn test_en_units() {
        let out = convert("100 usd to cny", &static_rates()).unwrap();
        assert_eq!(out.results[0], "723.00 人民币");
        let out = convert("10km", &static_rates()).unwrap();
        assert!(out.results[0].contains("千米") || out.results[0].contains("里"));
    }

    #[test]
    fn test_catalog_has_market_units() {
        let cat = catalog();
        let length = cat.iter().find(|c| c.id == "length").unwrap();
        assert!(length.units.iter().any(|u| u.id == "li"));
        let mass = cat.iter().find(|c| c.id == "mass").unwrap();
        assert!(mass.units.iter().any(|u| u.id == "jin"));
        let currency = cat.iter().find(|c| c.id == "currency").unwrap();
        assert!(currency.units.iter().any(|u| u.id == "CNY"));
    }

    #[test]
    fn test_convert_all_mass() {
        let res = convert_all("mass", "jin", 100.0, &static_rates(), false, None).unwrap();
        let kg = res.items.iter().find(|i| i.unit == "kg").unwrap();
        assert_eq!(kg.value, 50.0);
        let g = res.items.iter().find(|i| i.unit == "g").unwrap();
        assert_eq!(g.value, 50000.0);
    }

    #[test]
    fn test_convert_all_length_by_id() {
        let res = convert_all("length", "m", 1.0, &static_rates(), false, None).unwrap();
        let cm = res.items.iter().find(|i| i.unit == "cm").unwrap();
        assert!((cm.value - 100.0).abs() < 1e-9);
        let km = res.items.iter().find(|i| i.unit == "km").unwrap();
        assert!((km.value - 0.001).abs() < 1e-12);
    }

    #[test]
    fn test_convert_all_temperature() {
        let res = convert_all("temperature", "c", 100.0, &static_rates(), false, None).unwrap();
        let f = res.items.iter().find(|i| i.unit == "f").unwrap();
        assert!((f.value - 212.0).abs() < 1e-9);
    }

    #[test]
    fn test_convert_all_currency() {
        let res = convert_all("currency", "USD", 100.0, &static_rates(), false, None).unwrap();
        let cny = res.items.iter().find(|i| i.unit == "CNY").unwrap();
        assert!((cny.value - 723.0).abs() < 0.01);
    }

    #[test]
    fn test_no_match() {
        assert!(convert("hello world", &static_rates()).is_none());
    }
}
