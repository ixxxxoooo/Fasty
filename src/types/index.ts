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
  item_type: 'plugin' | 'setting' | 'app' | 'file';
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
export type ClipboardCategory = 'all' | 'text' | 'image' | 'file' | 'favorites';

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

/** 插件命令 */
export interface PluginCommand {
  name: string;
  title: string;
  subtitle: string;
  keywords: string[];
  shortcut: string;
}

/** 内容匹配规则 */
export interface ContentMatcher {
  type: string;
  pattern: string;
}

/** 插件清单 */
export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  icon: string;
  builtin: boolean;
  /** 插件分类：development / utility / system / network */
  category?: string;
  commands: PluginCommand[];
  permissions: string[];
  contentMatch?: ContentMatcher;
}

/** 插件信息 */
export interface PluginInfo extends PluginManifest {
  enabled: boolean;
  installed: boolean;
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
