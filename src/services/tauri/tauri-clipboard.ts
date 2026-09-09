// @author ixxxxoooo
// Tauri 桥接：剪贴板历史与系统剪贴板写入

import type { ClipboardEntry } from '@/types';
import { invoke } from '@tauri-apps/api/core';

/** 获取剪贴板历史（支持按类型筛选） */
export async function getClipboardHistory(limit?: number, contentType?: string): Promise<ClipboardEntry[]> {
  return invoke('get_clipboard_history', { limit: limit ?? 100, contentType });
}

/** 获取收藏的剪贴板条目 */
export async function getClipboardFavorites(limit?: number): Promise<ClipboardEntry[]> {
  return invoke('get_clipboard_favorites', { limit: limit ?? 100 });
}

/** 搜索剪贴板历史 */
export async function searchClipboard(query: string, limit?: number): Promise<ClipboardEntry[]> {
  return invoke('search_clipboard', { query, limit: limit ?? 50 });
}

/** 添加剪贴板条目 */
export async function addClipboardEntry(content: string, contentType?: string): Promise<void> {
  return invoke('add_clipboard_entry', { content, contentType: contentType ?? 'text' });
}

/** 删除剪贴板条目 */
export async function deleteClipboardEntry(id: number): Promise<void> {
  return invoke('delete_clipboard_entry', { id });
}

/** 清空剪贴板历史（保留置顶和收藏） */
export async function clearClipboardHistory(): Promise<void> {
  return invoke('clear_clipboard_history');
}

/** 切换剪贴板条目置顶状态 */
export async function toggleClipboardPin(id: number): Promise<void> {
  return invoke('toggle_clipboard_pin', { id });
}

/** 切换剪贴板条目收藏状态 */
export async function toggleClipboardFavorite(id: number): Promise<void> {
  return invoke('toggle_clipboard_favorite', { id });
}

/** 写入系统剪贴板（系统级 API） */
export async function writeToClipboard(content: string): Promise<void> {
  return invoke('write_to_clipboard', { content });
}

/**
 * 将本地图片文件写回系统剪贴板
 * @param path 图片绝对路径
 */
export async function writeImageFileToClipboard(path: string): Promise<void> {
  return invoke('write_image_file_to_clipboard', { path });
}
