// @author ixxxxoooo
//! 统一错误类型 — 取代散落各处的 `Result<_, String>`
//!
//! 设计要点：
//! - 内部按语义分类（权限 / 参数 / IO / 数据库 …），便于日志与后续按类处理；
//! - 序列化为纯字符串（Display 文案），前端 `invoke` 的 reject 契约保持不变；
//! - 提供与 `String` 的双向转换，允许存量模块渐进式迁移。

use serde::{Serialize, Serializer};

/// 应用统一错误
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    /// 权限被拒绝（插件未声明权限、访问越权等）
    #[error("{0}")]
    PermissionDenied(String),

    /// 调用参数不合法
    #[error("{0}")]
    InvalidArgument(String),

    /// 资源不存在
    #[error("{0}")]
    NotFound(String),

    /// 文件系统 / 进程 IO 错误
    #[error("IO 错误: {0}")]
    Io(#[from] std::io::Error),

    /// 数据库错误
    #[error("数据库错误: {0}")]
    Database(#[from] rusqlite::Error),

    /// JSON 序列化 / 反序列化错误
    #[error("JSON 错误: {0}")]
    Json(#[from] serde_json::Error),

    /// 异步任务（spawn_blocking 等）异常退出
    #[error("线程异常: {0}")]
    TaskJoin(String),

    /// 其它内部错误（存量 String 错误的兜底分类）
    #[error("{0}")]
    Internal(String),
}

/// 统一结果类型
pub type AppResult<T> = Result<T, AppError>;

impl AppError {
    /// 构造权限拒绝错误
    pub fn denied(msg: impl Into<String>) -> Self {
        Self::PermissionDenied(msg.into())
    }

    /// 构造参数错误
    pub fn invalid(msg: impl Into<String>) -> Self {
        Self::InvalidArgument(msg.into())
    }

    /// 为任意错误追加上下文前缀（保留分类的场景请直接构造对应变体）
    pub fn context(self, ctx: &str) -> Self {
        match self {
            Self::Internal(m) => Self::Internal(format!("{ctx}: {m}")),
            other => Self::Internal(format!("{ctx}: {other}")),
        }
    }
}

impl From<String> for AppError {
    fn from(msg: String) -> Self {
        Self::Internal(msg)
    }
}

impl From<&str> for AppError {
    fn from(msg: &str) -> Self {
        Self::Internal(msg.to_string())
    }
}

impl From<tokio::task::JoinError> for AppError {
    fn from(e: tokio::task::JoinError) -> Self {
        Self::TaskJoin(e.to_string())
    }
}

/// 允许仍返回 `Result<_, String>` 的存量函数直接对 AppError 使用 `?`
impl From<AppError> for String {
    fn from(e: AppError) -> Self {
        e.to_string()
    }
}

/// 前端契约：错误以字符串形式抛出
impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_serialize_as_plain_string() {
        let json = serde_json::to_string(&AppError::denied("权限拒绝")).unwrap();
        assert_eq!(json, "\"权限拒绝\"");
    }

    #[test]
    fn test_string_roundtrip() {
        let e: AppError = "出错了".into();
        let s: String = e.into();
        assert_eq!(s, "出错了");
    }

    #[test]
    fn test_io_error_converts() {
        let e: AppError = std::io::Error::new(std::io::ErrorKind::NotFound, "x").into();
        assert!(matches!(e, AppError::Io(_)));
        assert!(e.to_string().starts_with("IO 错误"));
    }

    #[test]
    fn test_context_prefix() {
        let e = AppError::invalid("键为空").context("写入设置");
        assert_eq!(e.to_string(), "写入设置: 键为空");
    }
}
