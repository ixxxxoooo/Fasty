// @author ixxxxoooo
// Tauri 桥接：剪贴板历史与系统剪贴板写入

import type { ClipboardEntry } from '@/types';
import { invoke } from '@tauri-apps/api/core';

/** 获取剪贴板历史（支持按类型筛选） */
export async function getClipboardHistory(limit?: number, contentType?: string): Promise<ClipboardEntry[]> {
  return invoke('get_clipboard_history', { limit: limit ?? 100, contentType });
}

/**
 * 将本地图片文件写回系统剪贴板
 * @param path 图片绝对路径
 */
