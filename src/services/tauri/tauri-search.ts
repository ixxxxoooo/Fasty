// @author ixxxxoooo
// Tauri 桥接：搜索、文件与应用

import type { FileResult, SearchItem } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { logger } from '@/utils/logger';

/** 搜索工具与命令 */
export async function searchItems(query: string): Promise<SearchItem[]> {
  logger.debug('tauri', `searchItems: query="${query}"`);
  const result = await invoke<SearchItem[]>('search', { query });
  logger.debug('tauri', `searchItems: ${result.length} 条结果`);
  return result;
}

/** 搜索本地文件 */
export async function searchFiles(query: string): Promise<FileResult[]> {
  logger.debug('tauri', `searchFiles: query="${query}"`);
  const result = await invoke<FileResult[]>('search_files', { query });
  logger.debug('tauri', `searchFiles: ${result.length} 条结果`);
  return result;
}

/** 打开 macOS 应用 */
export async function openApp(path: string): Promise<void> {
  logger.info('tauri', `openApp: ${path}`);
  return invoke('open_app', { path });
}

/** 获取应用图标 base64 PNG */
export async function getAppIcon(path: string): Promise<string | null> {
  logger.debug('tauri', `getAppIcon: ${path}`);
  return invoke<string | null>('get_app_icon', { path });
}

/** 刷新应用列表 */
export async function refreshApps(): Promise<void> {
  logger.info('tauri', 'refreshApps');
  return invoke('refresh_apps');
}
