// @author ixxxxoooo
// 简明英汉词典 — 搜索历史存储与展示

import type { Ref } from 'vue';
import { ref } from 'vue';
import { logger } from '@/utils/logger';
import { HISTORY_STORAGE_KEY, MAX_HISTORY } from '../constants';

export interface UseDictionaryHistoryReturn {
  searchHistory: Ref<string[]>
  loadHistory: () => void
  saveHistory: (word: string) => void
  clearHistory: () => void
  removeHistoryItem: (item: string, event?: Event) => void
}

export function useDictionaryHistory(): UseDictionaryHistoryReturn {
  const searchHistory = ref<string[]>([]);

  /** 加载搜索历史 */
  function loadHistory(): void {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed))
          searchHistory.value = (parsed as string[]).slice(0, MAX_HISTORY);
      }
    }
    catch (e: unknown) {
      logger.warn('dictionary', '加载历史记录失败', e);
    }
  }

  /** 保存搜索历史 */
  function saveHistory(word: string): void {
    const normalized = word.trim();
    if (!normalized)
      return;
    const filtered = searchHistory.value.filter(w => w.toLowerCase() !== normalized.toLowerCase());
    searchHistory.value = [normalized, ...filtered].slice(0, MAX_HISTORY);
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(searchHistory.value));
    }
    catch (e: unknown) {
      logger.warn('dictionary', '保存历史记录失败', e);
    }
  }

  /** 清空搜索历史 */
  function clearHistory(): void {
    searchHistory.value = [];
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    }
    catch (e: unknown) {
      logger.warn('dictionary', '清空历史记录失败', e);
    }
  }

  /** 删除单条历史记录 */
  function removeHistoryItem(item: string, event?: Event): void {
    event?.stopPropagation();
    searchHistory.value = searchHistory.value.filter(w => w !== item);
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(searchHistory.value));
    }
    catch (e: unknown) {
      logger.warn('dictionary', '更新历史记录失败', e);
    }
  }

  return {
    searchHistory,
    loadHistory,
    saveHistory,
    clearHistory,
    removeHistoryItem,
  };
}
