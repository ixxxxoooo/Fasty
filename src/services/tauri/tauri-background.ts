// @author ixxxxoooo
// Tauri 桥接：后台任务与离线词典

import { invoke } from '@tauri-apps/api/core';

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
