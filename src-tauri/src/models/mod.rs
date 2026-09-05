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
    pub shortcut: String,
}

/// 内容匹配规则
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContentMatcher {
    #[serde(rename = "type")]
    pub match_type: String,
    pub pattern: String,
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
    pub commands: Vec<PluginCommand>,
    pub permissions: Vec<String>,
    #[serde(rename = "contentMatch")]
    pub content_match: Option<ContentMatcher>,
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
