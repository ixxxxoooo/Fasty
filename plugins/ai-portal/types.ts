// @author ixxxxoooo
// ! AI 聚合入口插件类型定义与配置契约

/** 支持的 AI 官网 Provider ID */
export type AiProviderId = 'deepseek' | 'chatgpt' | 'gemini' | 'doubao' | 'kimi' | 'glm';

/** 单个 Provider 的静态描述 */
export interface AiProviderDef {
  /** 唯一标识（同时作为 feature.code） */
  id: AiProviderId
  /** 显示名称 */
  name: string
  /** 官网会话 URL */
  url: string
  /** browser 窗口唯一 ID */
  windowId: string
  /** logo 资源文件名（位于 assets/） */
  logoFile: string
  /** 品牌主色（用于卡片点缀） */
  accent: string
}

/** 单个窗口的逻辑像素尺寸 */
export interface WindowSize {
  width: number
  height: number
}

/** 插件全局偏好 */
export interface AiPortalSettings {
  /** 新建窗口是否默认置顶 */
  alwaysOnTop: boolean
  /** 全局默认窗口宽度（未记忆到具体 Provider 时回退） */
  width: number
  /** 全局默认窗口高度 */
  height: number
  /** 各 Provider 是否启用（聚合设置页展示与否） */
  enabledProviders: Record<AiProviderId, boolean>
  /** 各 Provider 独立窗口尺寸记忆 */
  windowSizes: Partial<Record<AiProviderId, WindowSize>>
}

/** 窗口运行态 */
export interface AiPortalWindowState {
  providerId: AiProviderId
  isOpen: boolean
  isAlwaysOnTop: boolean
  windowId: string
  lastActiveTime?: number
}

/** Rust 侧 browser-resized 事件载荷 */
export interface BrowserResizedPayload {
  id: string
  width: number
  height: number
}

/** 兼容旧命名 */
export type UbrowserResizedPayload = BrowserResizedPayload;
