// @author ixxxxoooo
// 插件相关类型

/** 工具执行结果 */
export interface ToolResult {
  success: boolean
  data: string
  error: string | null
}

/** Action 项 */
export interface ActionItem {
  id: string
  label: string
  icon: string
  shortcut?: string
  action: () => void | Promise<void>
  disabled?: boolean
  group?: string
}

/** 功能指令 — 对标 uTools feature @author ixxxxoooo */
export interface Feature {
  /** 功能编码（唯一标识） */
  code: string
  /** 功能说明（显示为副标题） */
  explain?: string
  /** 功能图标（lucide 图标名） */
  icon?: string
  /** 触发后是否隐藏主窗口直接执行（如截图、主题切换等） */
  mainHide?: boolean
  /** 指令列表 — 字符串为功能指令（关键词），对象为匹配指令 */
  cmds: FeatureCmd[]
}

/** 指令项 — 字符串（功能指令/关键词）或匹配指令对象 @author ixxxxoooo */
export type FeatureCmd = string | CmdMatcher;

/** 插件运行配置 */
export interface PluginSetting {
  /** 插件在主窗口中的默认高度（像素） */
  height?: number
  /** 是否单例模式运行（默认 true） */
  single?: boolean
  /** 分离窗口自定义配置 */
  detach?: DetachConfig
}

/** 分离窗口自定义配置 — 允许插件指定分离后的窗口尺寸和行为 */
export interface DetachConfig {
  /** 分离窗口宽度（逻辑像素） */
  width?: number
  /** 分离窗口高度（逻辑像素） */
  height?: number
  /** 分离窗口最小宽度 */
  minWidth?: number
  /** 分离窗口最小高度 */
  minHeight?: number
  /** 分离后是否默认置顶 */
  alwaysOnTop?: boolean
  /**
   * 窗口外壳样式（仅影响该插件的分离窗，不影响其他插件）
   * - default：标准标题栏高度（与主窗一致）
   * - compact：迷你标题栏（股票等）
   * - none：完全隐藏标题栏，由插件自行绘制外观（如桌宠）
   */
  chrome?: 'default' | 'compact' | 'none'
  /** 从 Launcher 打开时自动分离为悬浮窗 */
  autoOpen?: boolean
  /** 是否单例窗口（若已有独立窗口则不重复创建，直接激活聚焦点） */
  singleton?: boolean
  /** 是否单例窗口别名 */
  single?: boolean
  /** 窗口是否可自由缩放调整大小（默认由 chrome 决定，也可显式声明） */
  resizable?: boolean
  /** 窗口是否有系统阴影（默认由 chrome 决定，也可显式声明） */
  shadow?: boolean
}

/** 窗口匹配规则 — window 类型 cmds 的 match 字段（对标 uTools） @author ixxxxoooo */
export interface WindowMatch {
  /** 匹配的应用程序名/路径列表 */
  app?: string[]
  /** 匹配窗口标题（支持正则字符串） */
  title?: string
  /** 匹配窗口类名列表（Windows 专用） */
  class?: string[]
}

/** 匹配指令 — cmds 数组中的对象类型元素（对标 uTools cmds 匹配对象） @author ixxxxoooo */
export interface CmdMatcher {
  /** 匹配类型: regex | over | img | files | window */
  type: string
  /** 匹配指令名称（显示给用户） */
  label?: string
  /** 匹配正则/模式（对标 uTools 的 match 字段，支持字符串或 WindowMatch 对象） */
  match?: string | WindowMatch
  /** 排除正则（over 类型） */
  exclude?: string
  /** 最少字符/文件数 */
  minLength?: number
  /** 最多字符/文件数 */
  maxLength?: number
  /** 文件类型过滤（files: "file" | "directory"） */
  fileType?: string
  /** 文件扩展名（files 类型） */
  extensions?: string[]
}

/** 后台任务配置 — 插件可选的后台执行能力 @author ixxxxoooo */
export interface BackgroundConfig {
  /** 是否随插件启用自动启动 */
  autoStart?: boolean
  /** 后台服务列表 */
  services?: BackgroundService[]
}

/** 后台服务定义 @author ixxxxoooo */
export interface BackgroundService {
  /** 服务名称 */
  name: string
  /** 执行间隔（毫秒），0 表示只运行一次 */
  interval?: number
  /** 关联的命令标识 */
  command: string
}

/** 插件配置文件 (plugin.json) — 对标 uTools plugin.json 规范 @author ixxxxoooo */
export interface PluginManifest {
  id: string
  name: string
  /** 入口文件: .vue 为编译型内置插件，.html 为 iframe 加载的第三方插件 */
  main: string
  /** 插件图标文件路径（对标 uTools logo） */
  logo?: string
  version: string
  author: string
  description: string
  /** 插件图标名（lucide 兼容，从 features[0].icon 自动填充） */
  icon?: string
  /** 插件分类：development / utility / system / network */
  category?: string
  permissions: string[]
  /** 插件运行配置（对标 uTools pluginSetting） */
  pluginSetting?: PluginSetting
  /** 功能列表（对标 uTools features，合并原 commands + contentMatch） */
  features: Feature[]
  /** 后台任务配置（可选，P2 能力） */
  background?: BackgroundConfig
}

/** 插件信息（运行时状态） @author ixxxxoooo */
export interface PluginInfo extends PluginManifest {
  enabled: boolean
  installed: boolean
  /** 是否为内置插件（运行时判定，不在 plugin.json 中） */
  builtin: boolean
}

/** 插件进入时的动作信息 — 参考 uTools onPluginEnter */
export interface PluginEnterAction {
  /** 插件 ID */
  pluginId: string
  /** 命令编码（feature.code） */
  code: string
  /** 触发类型：text | img | file | regex | over | window */
  type: 'text' | 'img' | 'file' | 'regex' | 'over' | 'window'
  /** 匹配的数据内容 */
  payload: string | MatchFile[] | null
  /** 触发来源：main（主面板搜索）| hotkey（快捷键）| redirect（其他插件跳转） */
  from: 'main' | 'hotkey' | 'redirect'
}

/** 匹配的文件信息 */
export interface MatchFile {
  isFile: boolean
  isDirectory: boolean
  name: string
  path: string
}

/** 子输入框变化回调参数 */
export interface SubInputChangeDetail {
  text: string
}
