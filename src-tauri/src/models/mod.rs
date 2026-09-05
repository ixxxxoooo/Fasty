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
    /// 类型："tool" | "command" | "setting"
    pub item_type: String,
    pub keywords: Vec<String>,
    /// 匹配分数
    pub score: i64,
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
