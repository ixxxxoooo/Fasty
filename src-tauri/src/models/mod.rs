// @author ixxxxoooo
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
/// @author ixxxxoooo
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
/// @author ixxxxoooo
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
    /// 是否单例窗口（已有独立窗则激活而非新建）
    #[serde(default)]
    pub singleton: Option<bool>,
    /// 是否单例窗口（singleton 别名）
    #[serde(default)]
    pub single: Option<bool>,
    /// 窗口是否可自由缩放（chrome=none 时默认 false，显式声明可覆盖）
    #[serde(default)]
    pub resizable: Option<bool>,
    /// 窗口是否有系统阴影（chrome=none 时默认 false，显式声明可覆盖）
    #[serde(default)]
    pub shadow: Option<bool>,
}

/// 布尔默认值 true（用于 serde 反序列化）
fn default_true() -> bool {
    true
}

/// 匹配指令 — cmds 数组中的对象类型元素（对标 uTools cmds 匹配对象）
/// 支持 regex/over/img/files/window 类型
/// @author ixxxxoooo
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CmdMatcher {
    /// 匹配类型: regex | over | img | files | window
    #[serde(rename = "type")]
    pub match_type: String,
    /// 匹配指令名称（显示给用户）
    #[serde(default)]
    pub label: String,
    /// 匹配正则/模式（regex/over 类型使用字符串，window 类型使用 WindowMatch 对象）
    /// 使用 untagged 支持字符串或对象两种格式
    #[serde(default, rename = "match")]
    pub match_pattern: MatchField,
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

/// match 字段 — 支持字符串（regex/over）和对象（window）两种格式
/// @author ixxxxoooo
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum MatchField {
    /// 正则表达式字符串（regex/over 类型）
    Pattern(String),
    /// 窗口匹配规则对象（window 类型）
    Window(WindowMatch),
}

impl Default for MatchField {
    fn default() -> Self {
        MatchField::Pattern(String::new())
    }
}

impl MatchField {
    /// 获取字符串模式（regex/over 类型用）
    pub fn as_pattern(&self) -> &str {
        match self {
            MatchField::Pattern(s) => s,
            MatchField::Window(_) => "",
        }
    }

    /// 获取窗口匹配规则（window 类型用）
    pub fn as_window_match(&self) -> Option<&WindowMatch> {
        match self {
            MatchField::Window(wm) => Some(wm),
            MatchField::Pattern(_) => None,
        }
    }
}

/// 窗口匹配规则 — window 类型 cmds 的 match 字段（对标 uTools）
/// @author ixxxxoooo
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowMatch {
    /// 匹配的应用程序名/路径列表
    #[serde(default)]
    pub app: Vec<String>,
    /// 匹配窗口标题（支持正则字符串，如 "/^GitHub/"）
    #[serde(default)]
    pub title: Option<String>,
    /// 匹配窗口类名列表（Windows 专用，macOS 忽略）
    #[serde(default)]
    pub class: Vec<String>,
}

/// 活动窗口信息 — macOS 通过 Accessibility API 获取
/// @author ixxxxoooo
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActiveWindowInfo {
    /// 应用名称（如 "Google Chrome"）
    pub app_name: String,
    /// 应用 Bundle ID（如 "com.google.Chrome"）
    pub bundle_id: Option<String>,
    /// 应用可执行文件名（如 "Google Chrome.app"）
    pub app_file: String,
    /// 当前窗口标题
    pub window_title: String,
}

/// 内容匹配结果 — 返回匹配的插件及功能详情（支持多结果）
/// @author ixxxxoooo
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContentMatchResult {
    /// 匹配的插件 ID
    pub plugin_id: String,
    /// 匹配的功能编码
    pub feature_code: String,
    /// 匹配类型: regex | over | img | files | window
    pub match_type: String,
    /// 匹配指令标签（显示给用户）
    pub label: String,
    /// 插件名称
    pub plugin_name: String,
    /// 插件图标
    pub plugin_icon: String,
}

/// 后台任务配置 — 插件可选的后台执行能力
/// @author ixxxxoooo
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackgroundConfig {
    /// 是否随插件启用自动启动
    #[serde(default, rename = "autoStart")]
    pub auto_start: bool,
    /// 后台服务列表
    #[serde(default)]
    pub services: Vec<BackgroundService>,
}

/// 后台服务定义
/// @author ixxxxoooo
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackgroundService {
    /// 服务名称
    pub name: String,
    /// 执行间隔（毫秒），0 表示只运行一次
    #[serde(default)]
    pub interval: u64,
    /// 关联的命令标识
    pub command: String,
}

/// 插件配置文件 (plugin.json) — 对标 uTools plugin.json 规范
/// @author ixxxxoooo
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
    /// 后台任务配置（可选，P2 能力）
    #[serde(default)]
    pub background: Option<BackgroundConfig>,
}

/// 插件列表精简项（用于前端列表展示，避免序列化完整 manifest）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginListItem {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub version: String,
    pub enabled: bool,
    pub installed: bool,
    pub is_builtin: bool,
}

/// 插件信息（运行时状态）
/// builtin 由扫描来源决定，不存在于 plugin.json 中
/// @author ixxxxoooo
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

/// 后台任务信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackgroundTaskInfo {
    /// 插件 ID
    pub plugin_id: String,
    /// 任务名称
    pub task_name: String,
    /// 是否正在运行
    pub running: bool,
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

#[cfg(test)]
mod tests {
    use super::*;

    /// 便签等自绘矩形窗依赖 detach.shadow/resizable 经 get_plugins 回传前端；
    /// 字段丢失会导致首窗被当成异形挂件关掉系统阴影。
    #[test]
    fn detach_config_preserves_shadow_and_resizable() {
        let json = r#"{
            "width": 320,
            "height": 340,
            "chrome": "none",
            "autoOpen": true,
            "resizable": true,
            "shadow": true,
            "singleton": false
        }"#;
        let cfg: DetachConfig = serde_json::from_str(json).expect("deserialize");
        assert_eq!(cfg.resizable, Some(true));
        assert_eq!(cfg.shadow, Some(true));
        assert_eq!(cfg.singleton, Some(false));
        assert_eq!(cfg.chrome.as_deref(), Some("none"));

        let roundtrip = serde_json::to_value(&cfg).expect("serialize");
        assert_eq!(roundtrip["resizable"], true);
        assert_eq!(roundtrip["shadow"], true);
        assert_eq!(roundtrip["singleton"], false);
    }
}
