// @author ixxxxoooo
// Tauri 桥接：后台任务与离线词典

import { invoke } from '@tauri-apps/api/core';

/** 注册后台任务 */
export async function registerBackgroundTask(
  pluginId: string,
  taskName: string,
  intervalMs: number,
  command: string,
): Promise<void> {
  return invoke('register_background_task', { pluginId, taskName, intervalMs, command });
}

/** 启动指定插件的后台任务 */
export async function startBackgroundTasks(pluginId: string): Promise<void> {
  return invoke('start_background_tasks', { pluginId });
}

/** 停止指定插件的后台任务 */
export async function stopBackgroundTasks(pluginId: string): Promise<void> {
  return invoke('stop_background_tasks', { pluginId });
}

/** 单词定义信息 */
export interface WordDefinition {
  word: string
  phonetic: string
  phonetic_en?: string
  phonetic_us?: string
  brief_cn?: string
  definition: string
  examples?: string[]
}

/** 快速查词（离线优先，纳秒级响应） */
export async function dictLookup(word: string): Promise<WordDefinition | null> {
  return invoke<WordDefinition | null>('dict_lookup', { word });
}

/** 单词多维模糊/中文反向搜索（离线优先，极高响应速度） */
export async function dictSearch(query: string, limit?: number): Promise<WordDefinition[]> {
  return invoke<WordDefinition[]>('dict_search', { query, limit });
}
