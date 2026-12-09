// @author ixxxxoooo
//! 单位与货币静态数据表、类别目录（catalog）

use std::collections::HashMap;
use std::sync::LazyLock;

/// 换算类别
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Category {
    Length,
    Area,
    Volume,
    Mass,
    Temperature,
    Speed,
    Data,
    Time,
    Currency,
}

impl Category {
    pub(super) fn id(self) -> &'static str {
        match self {
            Category::Length => "length",
            Category::Area => "area",
            Category::Volume => "volume",
            Category::Mass => "mass",
            Category::Temperature => "temperature",
            Category::Speed => "speed",
            Category::Data => "data",
            Category::Time => "time",
            Category::Currency => "currency",
        }
    }

    pub(super) fn zh(self) -> &'static str {
        match self {
            Category::Length => "长度",
            Category::Area => "面积",
            Category::Volume => "体积",
            Category::Mass => "质量",
            Category::Temperature => "温度",
            Category::Speed => "速度",
            Category::Data => "数据",
            Category::Time => "时间",
            Category::Currency => "货币",
        }
    }

    pub(super) fn en(self) -> &'static str {
        match self {
            Category::Length => "Length",
            Category::Area => "Area",
            Category::Volume => "Volume",
            Category::Mass => "Mass",
            Category::Temperature => "Temperature",
            Category::Speed => "Speed",
            Category::Data => "Data",
            Category::Time => "Time",
            Category::Currency => "Currency",
        }
    }
}

/// 单位定义
pub(super) struct UnitSpec {
    pub(super) id: &'static str,
    pub(super) category: Category,
    /// 相对基准单位的系数（长度 m、面积 m²、体积 L、质量 kg、速度 m/s、数据 B、时间 s）
    pub(super) factor: f64,
    pub(super) zh: &'static str,
    pub(super) en: &'static str,
    pub(super) symbol: &'static str,
    pub(super) aliases: &'static [&'static str],
}

pub(super) const UNITS: &[UnitSpec] = &[
    // ── 长度（基准 m）──
    u(
        "nm",
        Category::Length,
        1e-9,
        "纳米",
        "Nanometer",
        "nm",
        &["纳米"],
    ),
    u(
        "um",
        Category::Length,
        1e-6,
        "微米",
        "Micrometer",
        "μm",
        &["微米"],
    ),
    u(
        "mm",
        Category::Length,
        0.001,
        "毫米",
        "Millimeter",
        "mm",
        &["毫米"],
    ),
    u(
        "cm",
        Category::Length,
        0.01,
        "厘米",
        "Centimeter",
        "cm",
        &["厘米", "公分"],
    ),
    u(
        "dm",
        Category::Length,
        0.1,
        "分米",
        "Decimeter",
        "dm",
        &["分米"],
    ),
    u(
        "m",
        Category::Length,
        1.0,
        "米",
        "Meter",
        "m",
        &["米", "公尺"],
    ),
    u(
        "km",
        Category::Length,
        1000.0,
        "千米",
        "Kilometer",
        "km",
        &["千米", "公里"],
    ),
    u("li", Category::Length, 500.0, "里", "Li", "里", &["市里"]),
    u(
        "zhang",
        Category::Length,
        10.0 / 3.0,
        "丈",
        "Zhang",
        "丈",
        &["市丈"],
    ),
    u(
        "chi",
        Category::Length,
        1.0 / 3.0,
        "尺",
        "Chi",
        "尺",
        &["市尺"],
    ),
    u(
        "cun",
        Category::Length,
        1.0 / 30.0,
        "寸",
        "Cun",
        "寸",
        &["市寸"],
    ),
    u(
        "in",
        Category::Length,
        0.0254,
        "英寸",
        "Inch",
        "in",
        &["inch", "inches", "吋"],
    ),
    u(
        "ft",
        Category::Length,
        0.3048,
        "英尺",
        "Foot",
        "ft",
        &["foot", "feet", "呎"],
    ),
    u(
        "yd",
        Category::Length,
        0.9144,
        "码",
        "Yard",
        "yd",
        &["yard", "yards"],
    ),
    u(
        "mi",
        Category::Length,
        1609.344,
        "英里",
        "Mile",
        "mi",
        &["mile", "miles"],
    ),
    u(
        "nmi",
        Category::Length,
        1852.0,
        "海里",
        "Nautical mile",
        "nmi",
        &["nauticalmile"],
    ),
    // ── 面积（基准 m²）──
    u(
        "cm2",
        Category::Area,
        0.0001,
        "平方厘米",
        "Square centimeter",
        "cm²",
        &["平方厘米"],
    ),
    u(
        "m2",
        Category::Area,
        1.0,
        "平方米",
        "Square meter",
        "m²",
        &["平方米", "平米", "sqm"],
    ),
    u(
        "km2",
        Category::Area,
        1_000_000.0,
        "平方千米",
        "Square kilometer",
        "km²",
        &["平方千米", "平方公里"],
    ),
    u(
        "ha",
        Category::Area,
        10_000.0,
        "公顷",
        "Hectare",
        "ha",
        &["hectare", "hectares"],
    ),
    u(
        "mu",
        Category::Area,
        2000.0 / 3.0,
        "亩",
        "Mu",
        "亩",
        &["市亩"],
    ),
    u(
        "qing",
        Category::Area,
        200_000.0 / 3.0,
        "顷",
        "Qing",
        "顷",
        &["市顷", "公顷顷"],
    ),
    u(
        "ft2",
        Category::Area,
        0.09290304,
        "平方英尺",
        "Square foot",
        "ft²",
        &["平方英尺", "sqft"],
    ),
    u(
        "in2",
        Category::Area,
        0.00064516,
        "平方英寸",
        "Square inch",
        "in²",
        &["平方英寸", "sqin"],
    ),
    u(
        "acre",
        Category::Area,
        4046.8564224,
        "英亩",
        "Acre",
        "acre",
        &["acres"],
    ),
    // ── 体积（基准 L）──
    u(
        "ml",
        Category::Volume,
        0.001,
        "毫升",
        "Milliliter",
        "mL",
        &["毫升"],
    ),
    u(
        "l",
        Category::Volume,
        1.0,
        "升",
        "Liter",
        "L",
        &["liter", "liters", "litre", "升", "公升"],
    ),
    u(
        "m3",
        Category::Volume,
        1000.0,
        "立方米",
        "Cubic meter",
        "m³",
        &["立方米"],
    ),
    u(
        "usgal",
        Category::Volume,
        3.785411784,
        "美制加仑",
        "US gallon",
        "gal",
        &["美加仑", "gallon", "gallons"],
    ),
    u(
        "ukgal",
        Category::Volume,
        4.54609,
        "英制加仑",
        "UK gallon",
        "gal",
        &["英加仑"],
    ),
    u(
        "qt",
        Category::Volume,
        0.946352946,
        "夸脱",
        "Quart",
        "qt",
        &["quart", "quarts"],
    ),
    u(
        "pt",
        Category::Volume,
        0.473176473,
        "品脱",
        "Pint",
        "pt",
        &["pint", "pints"],
    ),
    u(
        "cup",
        Category::Volume,
        0.2365882365,
        "杯",
        "Cup",
        "cup",
        &["cups"],
    ),
    // ── 质量（基准 kg）──
    u(
        "mg",
        Category::Mass,
        1e-6,
        "毫克",
        "Milligram",
        "mg",
        &["毫克"],
    ),
    u(
        "g",
        Category::Mass,
        0.001,
        "克",
        "Gram",
        "g",
        &["gram", "grams", "克"],
    ),
    u("jin", Category::Mass, 0.5, "斤", "Jin", "斤", &["市斤"]),
    u(
        "liang",
        Category::Mass,
        0.05,
        "两",
        "Liang",
        "两",
        &["市两"],
    ),
    u("qian", Category::Mass, 0.005, "钱", "Qian", "钱", &["市钱"]),
    u(
        "kg",
        Category::Mass,
        1.0,
        "千克",
        "Kilogram",
        "kg",
        &["kilogram", "kilograms", "公斤"],
    ),
    u("dan", Category::Mass, 50.0, "担", "Dan", "担", &["市担"]),
    u(
        "t",
        Category::Mass,
        1000.0,
        "吨",
        "Tonne",
        "t",
        &["tonne", "tonnes", "公吨"],
    ),
    u(
        "oz",
        Category::Mass,
        0.028349523125,
        "盎司",
        "Ounce",
        "oz",
        &["ounce", "ounces"],
    ),
    u(
        "lb",
        Category::Mass,
        0.45359237,
        "磅",
        "Pound",
        "lb",
        &["pound", "pounds", "lbs"],
    ),
    u(
        "st",
        Category::Mass,
        6.35029318,
        "英石",
        "Stone",
        "st",
        &["stone", "stones"],
    ),
    // ── 速度（基准 m/s）──
    u(
        "mps",
        Category::Speed,
        1.0,
        "米/秒",
        "Meter/second",
        "m/s",
        &["m/s"],
    ),
    u(
        "kmh",
        Category::Speed,
        1.0 / 3.6,
        "千米/时",
        "Kilometer/hour",
        "km/h",
        &["km/h", "kph", "公里每小时"],
    ),
    u(
        "mph",
        Category::Speed,
        0.44704,
        "英里/时",
        "Mile/hour",
        "mph",
        &["迈"],
    ),
    u(
        "kn",
        Category::Speed,
        0.514444,
        "节",
        "Knot",
        "kn",
        &["knot", "knots"],
    ),
    u(
        "fps",
        Category::Speed,
        0.3048,
        "英尺/秒",
        "Foot/second",
        "ft/s",
        &["ft/s"],
    ),
    // ── 数据（基准 B，1024 进制）──
    u(
        "b",
        Category::Data,
        1.0,
        "字节",
        "Byte",
        "B",
        &["byte", "bytes", "字节"],
    ),
    u(
        "kb",
        Category::Data,
        1024.0,
        "千字节",
        "Kilobyte",
        "KB",
        &["千字节"],
    ),
    u(
        "mb",
        Category::Data,
        1024.0 * 1024.0,
        "兆字节",
        "Megabyte",
        "MB",
        &["兆字节"],
    ),
    u(
        "gb",
        Category::Data,
        1_073_741_824.0,
        "吉字节",
        "Gigabyte",
        "GB",
        &["吉字节"],
    ),
    u(
        "tb",
        Category::Data,
        1_099_511_627_776.0,
        "太字节",
        "Terabyte",
        "TB",
        &["太字节"],
    ),
    u(
        "pb",
        Category::Data,
        1_125_899_906_842_624.0,
        "拍字节",
        "Petabyte",
        "PB",
        &[],
    ),
    // ── 时间（基准 s）──
    u(
        "ms",
        Category::Time,
        0.001,
        "毫秒",
        "Millisecond",
        "ms",
        &["millisecond", "毫秒"],
    ),
    u(
        "s",
        Category::Time,
        1.0,
        "秒",
        "Second",
        "s",
        &["sec", "second", "seconds"],
    ),
    u(
        "min",
        Category::Time,
        60.0,
        "分钟",
        "Minute",
        "min",
        &["minute", "minutes", "分"],
    ),
    u(
        "h",
        Category::Time,
        3600.0,
        "小时",
        "Hour",
        "h",
        &["hour", "hours", "时"],
    ),
    u(
        "d",
        Category::Time,
        86400.0,
        "天",
        "Day",
        "d",
        &["day", "days"],
    ),
    u(
        "week",
        Category::Time,
        604800.0,
        "周",
        "Week",
        "week",
        &["weeks", "星期"],
    ),
    u(
        "year",
        Category::Time,
        31_557_600.0,
        "年",
        "Year",
        "year",
        &["years"],
    ),
];

/// const 构造辅助
pub(super) const fn u(
    id: &'static str,
    category: Category,
    factor: f64,
    zh: &'static str,
    en: &'static str,
    symbol: &'static str,
    aliases: &'static [&'static str],
) -> UnitSpec {
    UnitSpec {
        id,
        category,
        factor,
        zh,
        en,
        symbol,
        aliases,
    }
}

/// 货币定义
pub(super) struct CurrencySpec {
    pub(super) code: &'static str,
    pub(super) zh: &'static str,
    pub(super) en: &'static str,
    pub(super) symbol: &'static str,
    pub(super) aliases: &'static [&'static str],
}

pub(super) const CURRENCIES: &[CurrencySpec] = &[
    CurrencySpec {
        code: "CNY",
        zh: "人民币",
        en: "Chinese Yuan",
        symbol: "¥",
        aliases: &["rmb", "元", "块", "人民币"],
    },
    CurrencySpec {
        code: "USD",
        zh: "美元",
        en: "US Dollar",
        symbol: "$",
        aliases: &["美金", "usd"],
    },
    CurrencySpec {
        code: "EUR",
        zh: "欧元",
        en: "Euro",
        symbol: "€",
        aliases: &["eur"],
    },
    CurrencySpec {
        code: "JPY",
        zh: "日元",
        en: "Japanese Yen",
        symbol: "¥",
        aliases: &["日圆", "jpy"],
    },
    CurrencySpec {
        code: "HKD",
        zh: "港币",
        en: "Hong Kong Dollar",
        symbol: "HK$",
        aliases: &["港元", "hkd"],
    },
    CurrencySpec {
        code: "GBP",
        zh: "英镑",
        en: "British Pound",
        symbol: "£",
        aliases: &["gbp"],
    },
    CurrencySpec {
        code: "KRW",
        zh: "韩元",
        en: "Korean Won",
        symbol: "₩",
        aliases: &["krw"],
    },
    CurrencySpec {
        code: "TWD",
        zh: "新台币",
        en: "New Taiwan Dollar",
        symbol: "NT$",
        aliases: &["台币", "twd"],
    },
    CurrencySpec {
        code: "AUD",
        zh: "澳元",
        en: "Australian Dollar",
        symbol: "A$",
        aliases: &["aud"],
    },
    CurrencySpec {
        code: "CAD",
        zh: "加元",
        en: "Canadian Dollar",
        symbol: "C$",
        aliases: &["cad"],
    },
    CurrencySpec {
        code: "CHF",
        zh: "瑞士法郎",
        en: "Swiss Franc",
        symbol: "CHF",
        aliases: &["chf", "瑞郎"],
    },
    CurrencySpec {
        code: "SGD",
        zh: "新加坡元",
        en: "Singapore Dollar",
        symbol: "S$",
        aliases: &["sgd"],
    },
    CurrencySpec {
        code: "THB",
        zh: "泰铢",
        en: "Thai Baht",
        symbol: "฿",
        aliases: &["thb"],
    },
    CurrencySpec {
        code: "MYR",
        zh: "马来西亚林吉特",
        en: "Malaysian Ringgit",
        symbol: "RM",
        aliases: &["myr", "马币"],
    },
    CurrencySpec {
        code: "INR",
        zh: "印度卢比",
        en: "Indian Rupee",
        symbol: "₹",
        aliases: &["inr"],
    },
    CurrencySpec {
        code: "RUB",
        zh: "俄罗斯卢布",
        en: "Russian Ruble",
        symbol: "₽",
        aliases: &["rub", "卢布"],
    },
    CurrencySpec {
        code: "BRL",
        zh: "巴西雷亚尔",
        en: "Brazilian Real",
        symbol: "R$",
        aliases: &["brl"],
    },
    CurrencySpec {
        code: "MXN",
        zh: "墨西哥比索",
        en: "Mexican Peso",
        symbol: "MX$",
        aliases: &["mxn", "比索"],
    },
    CurrencySpec {
        code: "NZD",
        zh: "新西兰元",
        en: "New Zealand Dollar",
        symbol: "NZ$",
        aliases: &["nzd"],
    },
    CurrencySpec {
        code: "SEK",
        zh: "瑞典克朗",
        en: "Swedish Krona",
        symbol: "kr",
        aliases: &["sek"],
    },
    CurrencySpec {
        code: "NOK",
        zh: "挪威克朗",
        en: "Norwegian Krone",
        symbol: "kr",
        aliases: &["nok"],
    },
    CurrencySpec {
        code: "DKK",
        zh: "丹麦克朗",
        en: "Danish Krone",
        symbol: "kr",
        aliases: &["dkk"],
    },
];

/// 无网络时的静态兜底汇率（相对 USD）
pub(super) static STATIC_RATES: LazyLock<HashMap<String, f64>> = LazyLock::new(|| {
    [
        ("USD", 1.0),
        ("CNY", 7.23),
        ("EUR", 0.92),
        ("GBP", 0.79),
        ("JPY", 151.0),
        ("HKD", 7.80),
        ("KRW", 1340.0),
        ("AUD", 1.52),
        ("CAD", 1.36),
        ("CHF", 0.88),
        ("SGD", 1.34),
        ("INR", 83.5),
        ("TWD", 32.0),
        ("THB", 36.5),
        ("MYR", 4.7),
        ("NZD", 1.64),
        ("SEK", 10.5),
        ("NOK", 10.7),
        ("DKK", 6.9),
        ("MXN", 17.1),
        ("RUB", 92.0),
        ("BRL", 5.1),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v))
    .collect()
});

/// 静态兜底汇率副本
pub fn static_rates() -> HashMap<String, f64> {
    STATIC_RATES.clone()
}

pub(super) fn rate_of(rates: &HashMap<String, f64>, code: &str) -> f64 {
    rates
        .get(code)
        .copied()
        .or_else(|| STATIC_RATES.get(code).copied())
        .unwrap_or(1.0)
}

/// 单位别名（含中文/英文/符号） → canonical id
pub(super) fn unit_alias_map() -> HashMap<String, &'static str> {
    let mut m = HashMap::new();
    for spec in UNITS {
        m.insert(spec.id.to_string(), spec.id);
        m.insert(spec.zh.to_string(), spec.id);
        m.insert(spec.en.to_lowercase(), spec.id);
        m.insert(spec.symbol.to_lowercase(), spec.id);
        for a in spec.aliases {
            m.insert(a.to_lowercase(), spec.id);
        }
    }
    m
}

/// 货币别名 → ISO 代码
pub(super) fn currency_alias(code: &str) -> Option<&'static CurrencySpec> {
    CURRENCIES.iter().find(|c| {
        c.code.eq_ignore_ascii_case(code)
            || c.zh == code
            || c.en.eq_ignore_ascii_case(code)
            || c.symbol == code
            || c.aliases.iter().any(|a| a.eq_ignore_ascii_case(code))
    })
}

// ─────────────────────────── 目录（供插件 UI） ───────────────────────────

#[derive(Debug, Clone, serde::Serialize)]
pub struct UnitInfo {
    pub id: String,
    pub name_zh: String,
    pub name_en: String,
    pub symbol: String,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct UnitCategory {
    pub id: String,
    pub name_zh: String,
    pub name_en: String,
    pub units: Vec<UnitInfo>,
}

pub(super) const CATEGORY_ORDER: [Category; 9] = [
    Category::Length,
    Category::Area,
    Category::Volume,
    Category::Mass,
    Category::Temperature,
    Category::Speed,
    Category::Data,
    Category::Time,
    Category::Currency,
];

/// 单位分类目录
pub fn catalog() -> Vec<UnitCategory> {
    let mut out = Vec::new();
    for cat in CATEGORY_ORDER {
        let mut units = Vec::new();
        if cat == Category::Currency {
            for c in CURRENCIES {
                units.push(UnitInfo {
                    id: c.code.to_string(),
                    name_zh: c.zh.to_string(),
                    name_en: c.en.to_string(),
                    symbol: c.symbol.to_string(),
                });
            }
        } else if cat == Category::Temperature {
            for (id, zh, en, sym) in [
                ("c", "摄氏度", "Celsius", "°C"),
                ("f", "华氏度", "Fahrenheit", "°F"),
                ("k", "开尔文", "Kelvin", "K"),
            ] {
                units.push(UnitInfo {
                    id: id.to_string(),
                    name_zh: zh.to_string(),
                    name_en: en.to_string(),
                    symbol: sym.to_string(),
                });
            }
        } else {
            for spec in UNITS.iter().filter(|s| s.category == cat) {
                units.push(UnitInfo {
                    id: spec.id.to_string(),
                    name_zh: spec.zh.to_string(),
                    name_en: spec.en.to_string(),
                    symbol: spec.symbol.to_string(),
                });
            }
        }
        out.push(UnitCategory {
            id: cat.id().to_string(),
            name_zh: cat.zh().to_string(),
            name_en: cat.en().to_string(),
            units,
        });
    }
    out
}
