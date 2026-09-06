// @author ygw

/** 文件搜索结果 */
export interface FileResult {
  name: string;
  path: string;
  file_type: 'file' | 'folder';
  size: number | null;
}

/** 搜索结果项 */
export interface SearchItem {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  item_type: 'plugin' | 'setting' | 'app' | 'file' | 'push' | 'web-quick';
  keywords: string[];
  score: number;
  plugin_id: string | null;
}

/** 剪贴板条目 */
export interface ClipboardEntry {
  id: number;
  content: string;
  content_type: 'text' | 'image' | 'file';
  source_app: string | null;
  is_pinned: boolean;
  is_favorited: boolean;
  created_at: string;
}

/** 剪贴板分类标签 */
export type ClipboardCategory = 'all' | 'text' | 'image' | 'favorites';

/** 设置项 */
export interface SettingItem {
  key: string;
  value: string;
  updated_at: string;
}

/** 自定义插件命令快捷键 */
export interface PluginShortcut {
  plugin_id: string;
  command_name: string;
  shortcut: string;
}

/** 工具执行结果 */
export interface ToolResult {
  success: boolean;
  data: string;
  error: string | null;
}

/** Action 项 */
export interface ActionItem {
  id: string;
  label: string;
  icon: string;
  shortcut?: string;
  action: () => void | Promise<void>;
  disabled?: boolean;
  group?: string;
}

/** 功能指令 — 对标 uTools feature @author ygw */
export interface Feature {
  /** 功能编码（唯一标识） */
  code: string;
  /** 功能说明（显示为副标题） */
  explain?: string;
  /** 功能图标（lucide 图标名） */
  icon?: string;
  /** 触发后是否隐藏主窗口直接执行（如截图、主题切换等） */
  mainHide?: boolean;
  /** 指令列表 — 字符串为功能指令（关键词），对象为匹配指令 */
  cmds: FeatureCmd[];
}

/** 指令项 — 字符串（功能指令/关键词）或匹配指令对象 @author ygw */
export type FeatureCmd = string | CmdMatcher;

/** 插件运行配置 */
export interface PluginSetting {
  /** 插件在主窗口中的默认高度（像素） */
  height?: number;
  /** 是否单例模式运行（默认 true） */
  single?: boolean;
  /** 分离窗口自定义配置 */
  detach?: DetachConfig;
}

/** 分离窗口自定义配置 — 允许插件指定分离后的窗口尺寸和行为 */
export interface DetachConfig {
  /** 分离窗口宽度（逻辑像素） */
  width?: number;
  /** 分离窗口高度（逻辑像素） */
  height?: number;
  /** 分离窗口最小宽度 */
  minWidth?: number;
  /** 分离窗口最小高度 */
  minHeight?: number;
  /** 分离后是否默认置顶 */
  alwaysOnTop?: boolean;
  /**
   * 窗口外壳样式（仅影响该插件的分离窗，不影响其他插件）
   * - default：标准标题栏高度（与主窗一致）
   * - compact：迷你标题栏（股票等）
   * - none：完全隐藏标题栏，由插件自行绘制外观（如桌宠）
   */
  chrome?: 'default' | 'compact' | 'none';
  /** 从 Launcher 打开时自动分离为悬浮窗 */
  autoOpen?: boolean;
}

/** 匹配指令 — cmds 数组中的对象类型元素（对标 uTools cmds 匹配对象） @author ygw */
export interface CmdMatcher {
  /** 匹配类型: regex | over | img | files | window */
  type: string;
  /** 匹配指令名称（显示给用户） */
  label?: string;
  /** 匹配正则/模式（对标 uTools 的 match 字段） */
  match?: string;
  /** 排除正则（over 类型） */
  exclude?: string;
  /** 最少字符/文件数 */
  minLength?: number;
  /** 最多字符/文件数 */
  maxLength?: number;
  /** 文件类型过滤（files: "file" | "directory"） */
  fileType?: string;
  /** 文件扩展名（files 类型） */
  extensions?: string[];
}

/** 插件配置文件 (plugin.json) — 对标 uTools plugin.json 规范 @author ygw */
export interface PluginManifest {
  id: string;
  name: string;
  /** 入口文件: .vue 为编译型内置插件，.html 为 iframe 加载的第三方插件 */
  main: string;
  /** 插件图标文件路径（对标 uTools logo） */
  logo?: string;
  version: string;
  author: string;
  description: string;
  /** 插件图标名（lucide 兼容，从 features[0].icon 自动填充） */
  icon?: string;
  /** 插件分类：development / utility / system / network */
  category?: string;
  permissions: string[];
  /** 插件运行配置（对标 uTools pluginSetting） */
  pluginSetting?: PluginSetting;
  /** 功能列表（对标 uTools features，合并原 commands + contentMatch） */
  features: Feature[];
}

/** 插件信息（运行时状态） @author ygw */
export interface PluginInfo extends PluginManifest {
  enabled: boolean;
  installed: boolean;
  /** 是否为内置插件（运行时判定，不在 plugin.json 中） */
  builtin: boolean;
}

// ─────── 系统 API 相关类型 ───────

/** 平台信息 */
export interface PlatformInfo {
  os: string;
  arch: string;
  family: string;
}

/** 窗口类型信息 */
export interface WindowTypeInfo {
  window_type: 'main' | 'plugin' | 'detach';
  label: string;
}

/** 文件选择对话框过滤器 */
export interface DialogFilter {
  name: string;
  extensions: string[];
}

/** 文件选择对话框选项 */
export interface OpenDialogOptions {
  title?: string;
  default_path?: string;
  filters?: DialogFilter[];
  multiple?: boolean;
  directory?: boolean;
}

/** 文件保存对话框选项 */
export interface SaveDialogOptions {
  title?: string;
  default_path?: string;
  filters?: DialogFilter[];
}

/** 显示器信息 */
export interface DisplayInfo {
  name: string | null;
  width: number;
  height: number;
  x: number;
  y: number;
  scale_factor: number;
}

/** 鼠标位置 */
export interface CursorPosition {
  x: number;
  y: number;
}

/** 文件元数据 */
export interface FileMetadataInfo {
  size: number;
  is_dir: boolean;
  is_file: boolean;
  readonly: boolean;
  modified: string | null;
  created: string | null;
}

/** 目录项 */
export interface DirEntry {
  name: string;
  path: string;
  is_dir: boolean;
  is_file: boolean;
  size: number;
}

/** 插件数据条目 */
export interface PluginDataItem {
  key: string;
  value: string;
  updated_at: string;
}

/** HTTP 请求选项 */
export interface HttpRequestOptions {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  headers?: Record<string, string>;
  body?: string;
  timeout?: number;
}

/** HTTP 响应 */
export interface HttpResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/** 命令执行结果 */
export interface CommandResult {
  stdout: string;
  stderr: string;
  exit_code: number | null;
}

/** 取色器结果 */
export interface ColorPickResult {
  hex: string;
  rgb: string;
  r: number;
  g: number;
  b: number;
}

/** 插件进入时的动作信息 — 参考 uTools onPluginEnter */
export interface PluginEnterAction {
  /** 插件 ID */
  pluginId: string;
  /** 命令编码（feature.code） */
  code: string;
  /** 触发类型：text | img | file | regex | over | window */
  type: 'text' | 'img' | 'file' | 'regex' | 'over' | 'window';
  /** 匹配的数据内容 */
  payload: string | MatchFile[] | null;
  /** 触发来源：main（主面板搜索）| hotkey（快捷键）| redirect（其他插件跳转） */
  from: 'main' | 'hotkey' | 'redirect';
}

/** 匹配的文件信息 */
export interface MatchFile {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  path: string;
}

/** 搜索框推送结果 — 参考 uTools mainPush */
export interface MainPushResult {
  icon: string;
  title: string;
  text: string;
}

/** 子输入框变化回调参数 */
export interface SubInputChangeDetail {
  text: string;
}
