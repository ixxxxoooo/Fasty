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

/// 插件命令
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginCommand {
    pub name: String,
    pub title: String,
    pub subtitle: String,
    pub keywords: Vec<String>,
    #[serde(default)]
    pub shortcut: String,
    /// 触发后是否隐藏主窗口直接执行（如截图、粘贴等）
    #[serde(default, rename = "mainHide")]
    pub main_hide: Option<bool>,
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

/// 内容匹配规则（参考 uTools 的 regex/over/img/files/window 类型）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContentMatcher {
    #[serde(rename = "type")]
    pub match_type: String,
    /// 匹配指令名称（显示给用户）
    #[serde(default)]
    pub label: String,
    /// 正则表达式（regex 类型使用）
    #[serde(default)]
    pub pattern: String,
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

/// 插件清单
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    pub icon: String,
    pub builtin: bool,
    /// 插件分类：development / utility / system / network
    #[serde(default)]
    pub category: Option<String>,
    /// 插件 UI 入口文件（第三方插件必填，如 "index.html"）
    /// 内置插件不需要此字段（使用编译进应用的 Vue 组件）
    #[serde(default)]
    pub main: Option<String>,
    pub commands: Vec<PluginCommand>,
    pub permissions: Vec<String>,
    /// 插件运行配置
    #[serde(default, rename = "pluginSetting")]
    pub plugin_setting: Option<PluginSetting>,
    /// 内容匹配规则（支持多个匹配规则）
    #[serde(rename = "contentMatch")]
    pub content_match: Option<Vec<ContentMatcher>>,
}

/// 插件信息（运行时状态）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginInfo {
    #[serde(flatten)]
    pub manifest: PluginManifest,
    pub enabled: bool,
    pub installed: bool,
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
