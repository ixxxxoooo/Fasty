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
  commands: PluginCommand[];
  permissions: string[];
  contentMatch?: ContentMatcher;
}

/** 插件信息 */
export interface PluginInfo extends PluginManifest {
  enabled: boolean;
  installed: boolean;
}
