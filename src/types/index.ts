// @author ygw

/** 搜索结果项 */
export interface SearchItem {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  item_type: 'tool' | 'command' | 'setting';
  keywords: string[];
  score: number;
}

/** 剪贴板条目 */
export interface ClipboardEntry {
  id: number;
  content: string;
  content_type: 'text' | 'image' | 'file';
  source_app: string | null;
  is_pinned: boolean;
  created_at: string;
}

/** 设置项 */
export interface SettingItem {
  key: string;
  value: string;
  updated_at: string;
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

/** 路由页面类型 */
export type ViewType = 'launcher' | 'tool' | 'settings';
