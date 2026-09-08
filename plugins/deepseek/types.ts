// @author ixxxxoooo
// ! DeepSeek 插件类型定义与配置契约

export interface DeepSeekSettings {
  /** 进入插件时是否自动呼出会话窗口（默认 true） */
  autoSummon: boolean
  /** 窗口是否默认置顶（默认 false） */
  alwaysOnTop: boolean
  /** 窗口宽度（默认 1100） */
  width: number
  /** 窗口高度（默认 780） */
  height: number
}

export interface DeepSeekWindowState {
  /** 窗口当前是否已创建/可见 */
  isOpen: boolean
  /** 当前是否置顶 */
  isAlwaysOnTop: boolean
  /** 窗口唯一 ID */
  windowId: string
  /** 最近呼出时间戳 */
  lastActiveTime?: number
}
