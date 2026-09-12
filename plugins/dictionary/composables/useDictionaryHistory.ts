// @author ixxxxoooo
// 简明英汉词典 — 搜索历史存储与展示

import type { Ref } from 'vue';
import { ref } from 'vue';
import { createPluginDatabase } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { HISTORY_STORAGE_KEY, MAX_HISTORY } from '../constants';

const HISTORY_DB_KEY = 'search_history';

const database = createPluginDatabase('dictionary');

export interface UseDictionaryHistoryReturn {
  searchHistory: Ref<string[]>
  loadHistory: () => void
  saveHistory: (word: string) => void
  clearHistory: () => void
  removeHistoryItem: (item: string, event?: Event) => void
}

function parseHistory(raw: string): string[] {
  const parsed = JSON.parse(raw) as unknown;
  return Array.isArray(parsed) ? (parsed as string[]).slice(0, MAX_HISTORY) : [];
}

async function persistHistory(list: string[]): Promise<void> {
  const serialized = JSON.stringify(list);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, serialized);
  }
  catch (e: unknown) {
    logger.warn('dictionary', '保存历史记录到 localStorage 失败', e);
  }
  try {
    await database.put(HISTORY_DB_KEY, serialized);
  }
  catch (e: unknown) {
    logger.warn('dictionary', '保存历史记录到数据库失败', e);
  }
}

export function useDictionaryHistory(): UseDictionaryHistoryReturn {
  const searchHistory = ref<string[]>([]);

  async function loadHistory(): Promise<void> {
    try {
      const dbRaw = await database.get(HISTORY_DB_KEY);
      if (typeof dbRaw === 'string' && dbRaw) {
        searchHistory.value = parseHistory(dbRaw);
        return;
      }
    }
    catch (e: unknown) {
      logger.debug('dictionary', '从数据库加载历史失败，尝试 localStorage', e);
    }

    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        searchHistory.value = parseHistory(raw);
      }
    }
    catch (e: unknown) {
      logger.warn('dictionary', '加载历史记录失败', e);
    }
  }

  function saveHistory(word: string): void {
    const normalized = word.trim();
    if (!normalized)
      return;
    const filtered = searchHistory.value.filter(w => w.toLowerCase() !== normalized.toLowerCase());
    searchHistory.value = [normalized, ...filtered].slice(0, MAX_HISTORY);
    void persistHistory(searchHistory.value);
  }

  function clearHistory(): void {
    searchHistory.value = [];
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    }
    catch (e: unknown) {
      logger.warn('dictionary', '清空历史 localStorage 失败', e);
    }
    void database.remove(HISTORY_DB_KEY).catch((e: unknown) => {
      logger.debug('dictionary', '清空历史数据库失败', e);
    });
  }

  function removeHistoryItem(item: string, event?: Event): void {
    event?.stopPropagation();
    searchHistory.value = searchHistory.value.filter(w => w !== item);
    void persistHistory(searchHistory.value);
  }

  return {
    searchHistory,
    loadHistory: () => {
      void loadHistory();
    },
    saveHistory,
    clearHistory,
    removeHistoryItem,
  };
}
