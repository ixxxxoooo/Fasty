// @author ygw
import { invoke } from '@tauri-apps/api/core';
import type { ClipboardEntry, SearchItem, SettingItem, ToolResult } from '@/types';

/** 搜索工具与命令 */
export async function searchItems(query: string): Promise<SearchItem[]> {
  return invoke('search', { query });
}

/** 获取单个设置项 */
export async function getSetting(key: string): Promise<string | null> {
  return invoke('get_setting', { key });
}

/** 保存设置项 */
export async function setSetting(key: string, value: string): Promise<void> {
  return invoke('set_setting', { key, value });
}

/** 获取所有设置项 */
export async function getAllSettings(): Promise<SettingItem[]> {
  return invoke('get_all_settings');
}

/** 获取剪贴板历史 */
export async function getClipboardHistory(limit?: number): Promise<ClipboardEntry[]> {
  return invoke('get_clipboard_history', { limit: limit ?? 50 });
}

/** 添加剪贴板条目 */
export async function addClipboardEntry(content: string, contentType?: string): Promise<void> {
  return invoke('add_clipboard_entry', { content, contentType: contentType ?? 'text' });
}

/** 删除剪贴板条目 */
export async function deleteClipboardEntry(id: number): Promise<void> {
  return invoke('delete_clipboard_entry', { id });
}

/** 清空剪贴板历史 */
export async function clearClipboardHistory(): Promise<void> {
  return invoke('clear_clipboard_history');
}

/** 切换剪贴板条目置顶状态 */
export async function toggleClipboardPin(id: number): Promise<void> {
  return invoke('toggle_clipboard_pin', { id });
}

/** JSON 格式化 */
export async function formatJson(input: string, indent?: number): Promise<ToolResult> {
  return invoke('format_json', { input, indent: indent ?? 2 });
}

/** JSON 压缩 */
export async function minifyJson(input: string): Promise<ToolResult> {
  return invoke('minify_json', { input });
}

/** 时间戳转日期 */
export async function timestampToDate(timestamp: number, format?: string): Promise<ToolResult> {
  return invoke('timestamp_to_date', { timestamp, format });
}

/** 日期转时间戳 */
export async function dateToTimestamp(dateStr: string): Promise<ToolResult> {
  return invoke('date_to_timestamp', { dateStr });
}

/** 获取当前时间戳 */
export async function getCurrentTimestamp(): Promise<ToolResult> {
  return invoke('get_current_timestamp');
}

/** 数学表达式计算 */
export async function calculate(expression: string): Promise<ToolResult> {
  return invoke('calculate', { expression });
}
