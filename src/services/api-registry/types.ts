// @author ixxxxoooo
/**
 * API 注册表类型定义
 */

/** API 定义 — 描述单个 API 方法的完整规格 */
export interface ApiDefinition {
  /** Tauri invoke 命令名，为 null 表示走 emit 事件 */
  invoke: string | null
  /** 所需权限标识，undefined 表示无需权限 */
  permission?: string
  /** 是否自动注入 pluginId 参数（数据隔离或 Rust 侧审计用） */
  injectPluginId?: boolean
  /** 参数映射：将 SDK 传入的 args 数组转换为 invoke/emit 的参数对象 */
  // eslint-disable-next-line ts/no-explicit-any -- 动态 API 生成器需接受任意参数签名
  mapArgs: (...args: any[]) => Record<string, unknown>
  /** emit 模式的事件名（invoke 为 null 时使用） */
  emitEvent?: string
}

/** SDK 方法元数据 — 用于自动生成 fasty-sdk.js */
export interface SdkMethodMeta {
  /** SDK 方法名（如 "shell.openPath"） */
  method: string
  /** 挂载到 fasty 对象的路径，'.' 分隔表示嵌套（如 "db.put" → fasty.db.put） */
  path: string
  /** 参数名列表（用于生成 function(a, b) 签名） */
  params: string[]
}
