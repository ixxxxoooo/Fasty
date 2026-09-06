// @author ygw
//! 数据模型定义

use serde::{Deserialize, Serialize};

/// 搜索结果项
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchItem {
    pub id: String,
    pub title: String,
    pub subtitle: String,
    /// 图标名称（前端使用 lucide 图标）
    pub icon: String,
    /// 类型："plugin" | "setting" | "app" | "file"
    pub item_type: String,
    pub keywords: Vec<String>,
    /// 匹配分数
    pub score: i64,
    /// 所属插件 ID（设置项为 None）
    pub plugin_id: Option<String>,
}

/// 剪贴板条目
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClipboardEntry {
    pub id: i64,
    pub content: String,
    /// 内容类型："text" | "image" | "file"
    pub content_type: String,
    pub source_app: Option<String>,
    pub is_pinned: bool,
    pub is_favorited: bool,
    pub created_at: String,
}

/// 设置项
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SettingItem {
    pub key: String,
    pub value: String,
    pub updated_at: String,
}

/// 工具执行结果
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolResult {
    pub success: bool,
    pub data: String,
    pub error: Option<String>,
}

impl ToolResult {
    /// 创建成功结果
    pub fn ok(data: impl Into<String>) -> Self {
        Self {
            success: true,
            data: data.into(),
            error: None,
        }
    }

    /// 创建失败结果
    pub fn err(error: impl Into<String>) -> Self {
        Self {
            success: false,
            data: String::new(),
            error: Some(error.into()),
        }
    }
}

/// 自定义插件命令快捷键
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginShortcut {
    pub plugin_id: String,
    pub command_name: String,
    pub shortcut: String,
}

/// 功能指令 — features 数组中的每个元素（对标 uTools feature）
/// @author ygw
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Feature {
    /// 功能编码（唯一标识，如 "format"、"capture"）
    pub code: String,
    /// 功能说明（显示为副标题）
    #[serde(default)]
    pub explain: String,
    /// 功能图标（lucide 图标名）
    #[serde(default)]
    pub icon: String,
    /// 触发后是否隐藏主窗口直接执行（如截图、主题切换等）
    #[serde(default, rename = "mainHide")]
    pub main_hide: Option<bool>,
    /// 指令列表 — 字符串为功能指令（关键词），对象为匹配指令
    pub cmds: Vec<FeatureCmd>,
}

/// 指令项 — cmds 数组中的元素，可以是字符串（功能指令）或对象（匹配指令）
/// @author ygw
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum FeatureCmd {
    /// 功能指令（字符串关键词，第一个作为显示标题）
    Keyword(String),
    /// 匹配指令（内容匹配规则对象）
    Matcher(CmdMatcher),
}

/// 插件运行配置
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginSetting {
    /// 插件在主窗口中的默认高度（像素）
    #[serde(default)]
    pub height: Option<u32>,
    /// 是否单例模式运行（默认 true）
    #[serde(default = "default_true")]
    pub single: bool,
    /// 分离窗口自定义配置（可选）
    #[serde(default)]
    pub detach: Option<DetachConfig>,
}

/// 分离窗口自定义配置 — 允许插件指定分离后的窗口尺寸和行为
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DetachConfig {
    /// 分离窗口宽度（逻辑像素）
    #[serde(default)]
    pub width: Option<u32>,
    /// 分离窗口高度（逻辑像素）
    #[serde(default)]
    pub height: Option<u32>,
    /// 分离窗口最小宽度
    #[serde(rename = "minWidth", default)]
    pub min_width: Option<u32>,
    /// 分离窗口最小高度
    #[serde(rename = "minHeight", default)]
    pub min_height: Option<u32>,
    /// 分离后是否默认置顶
    #[serde(rename = "alwaysOnTop", default)]
    pub always_on_top: Option<bool>,
    /// 窗口外壳：default=标准标题栏 / compact=迷你标题栏 / none=无标题栏（完全自定义）
    #[serde(default)]
    pub chrome: Option<String>,
    /// 从 Launcher 进入时是否自动分离为悬浮窗
    #[serde(rename = "autoOpen", default)]
    pub auto_open: Option<bool>,
}

/// 布尔默认值 true（用于 serde 反序列化）
fn default_true() -> bool {
    true
}

/// 匹配指令 — cmds 数组中的对象类型元素（对标 uTools cmds 匹配对象）
/// 支持 regex/over/img/files/window 类型
/// @author ygw
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CmdMatcher {
    /// 匹配类型: regex | over | img | files | window
    #[serde(rename = "type")]
    pub match_type: String,
    /// 匹配指令名称（显示给用户）
    #[serde(default)]
    pub label: String,
    /// 匹配正则/模式（对标 uTools 的 match 字段）
    #[serde(default, rename = "match")]
    pub match_pattern: String,
    /// 排除正则（over 类型使用）
    #[serde(default)]
    pub exclude: Option<String>,
    /// 最少字符/文件数
    #[serde(default, rename = "minLength")]
    pub min_length: Option<usize>,
    /// 最多字符/文件数
    #[serde(default, rename = "maxLength")]
    pub max_length: Option<usize>,
    /// 文件类型过滤（files 类型: "file" | "directory"）
    #[serde(default, rename = "fileType")]
    pub file_type: Option<String>,
    /// 文件扩展名过滤（files 类型使用）
    #[serde(default)]
    pub extensions: Option<Vec<String>>,
}

/// 插件配置文件 (plugin.json) — 对标 uTools plugin.json 规范
/// @author ygw
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginManifest {
    /// 插件唯一标识（Fasty 扩展字段）
    pub id: String,
    /// 插件显示名称（Fasty 扩展字段）
    pub name: String,
    /// 入口文件: .vue 为编译型内置插件，.html 为 iframe 加载的第三方插件
    pub main: String,
    /// 插件图标文件路径（对标 uTools logo）
    #[serde(default)]
    pub logo: Option<String>,
    pub version: String,
    pub author: String,
    pub description: String,
    /// 插件图标名（lucide 兼容，从 features[0].icon 自动填充）
    #[serde(default)]
    pub icon: String,
    /// 插件分类：development / utility / system / network
    #[serde(default)]
    pub category: Option<String>,
    /// 权限声明
    #[serde(default)]
    pub permissions: Vec<String>,
    /// 插件运行配置（对标 uTools pluginSetting）
    #[serde(default, rename = "pluginSetting")]
    pub plugin_setting: Option<PluginSetting>,
    /// 功能列表（对标 uTools features，合并原 commands + contentMatch）
    pub features: Vec<Feature>,
}

/// 插件信息（运行时状态）
/// builtin 由扫描来源决定，不存在于 plugin.json 中
/// @author ygw
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginInfo {
    #[serde(flatten)]
    pub manifest: PluginManifest,
    pub enabled: bool,
    pub installed: bool,
    /// 是否为内置插件（运行时判定：main 以 .vue 结尾 或 来自内置目录）
    pub builtin: bool,
}

/// macOS 应用信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppInfo {
    pub name: String,
    pub path: String,
    pub bundle_id: Option<String>,
    /// base64 编码的 PNG 图标（可选，首次加载后缓存）
    pub icon_base64: Option<String>,
}

/// 文件搜索结果
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileResult {
    pub name: String,
    pub path: String,
    /// "file" | "folder"
    pub file_type: String,
    pub size: Option<u64>,
}

/// 插件向搜索框推送的结果项
#[allow(dead_code)]
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MainPushResult {
    pub icon: String,
    pub title: String,
    pub text: String,
}

/// 取色器结果
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ColorPickResult {
    pub hex: String,
    pub rgb: String,
    pub r: u8,
    pub g: u8,
    pub b: u8,
}
