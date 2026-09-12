// @author ixxxxoooo
// 翻译助手 — 历史记录管理

import type { ComputedRef, Ref } from 'vue';
import type { HistoryItem } from '../types';
import { ref } from 'vue';
import { createPluginDatabase } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const HISTORY_STORAGE_KEY = 'fasty_translation_history';
const HISTORY_DB_KEY = 'translation_history';
const MAX_HISTORY_ITEMS = 20;

const database = createPluginDatabase('translator');

export interface UseTranslatorHistoryOptions {
  effectiveSource: ComputedRef<string>
  effectiveTarget: ComputedRef<string>
  t: (key: string, ...args: unknown[]) => string
  input: Ref<string>
  result: Ref<string>
}

export interface UseTranslatorHistoryReturn {
  historyList: Ref<HistoryItem[]>
  showHistoryDrawer: Ref<boolean>
  loadHistory: () => void
  saveToHistory: (src: string, res: string, eng: string) => void
  clearHistory: () => void
  restoreHistory: (item: HistoryItem) => void
}

function parseHistory(raw: string): HistoryItem[] {
  const parsed = JSON.parse(raw) as unknown;
  return Array.isArray(parsed) ? (parsed as HistoryItem[]) : [];
}

async function persistHistory(list: HistoryItem[]): Promise<void> {
  const serialized = JSON.stringify(list);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, serialized);
  }
  catch (e: unknown) {
    logger.warn('translator', '保存翻译历史到 localStorage 失败', e);
  }
  try {
    await database.put(HISTORY_DB_KEY, serialized);
  }
  catch (e: unknown) {
    logger.warn('translator', '保存翻译历史到数据库失败', e);
  }
}

export function useTranslatorHistory(options: UseTranslatorHistoryOptions): UseTranslatorHistoryReturn {
  const { effectiveSource, effectiveTarget, t, input, result } = options;

  const historyList = ref<HistoryItem[]>([]);
  const showHistoryDrawer = ref(false);

  async function loadHistory(): Promise<void> {
    try {
      const dbRaw = await database.get(HISTORY_DB_KEY);
      if (typeof dbRaw === 'string' && dbRaw) {
        historyList.value = parseHistory(dbRaw);
        return;
      }
    }
    catch (e: unknown) {
      logger.debug('translator', '从数据库加载翻译历史失败，尝试 localStorage', e);
    }

    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        historyList.value = parseHistory(raw);
      }
    }
    catch (e: unknown) {
      logger.warn('translator', '加载翻译历史失败', e);
    }
  }

  function saveToHistory(src: string, res: string, eng: string): void {
    if (!src.trim() || !res.trim() || res.startsWith(t('translator.failedPrefix')))
      return;
    const item: HistoryItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sourceText: src.slice(0, 300),
      resultText: res.slice(0, 300),
      from: effectiveSource.value,
      to: effectiveTarget.value,
      engine: eng,
      timestamp: Date.now(),
    };
    historyList.value = [item, ...historyList.value.filter(h => h.sourceText !== item.sourceText)].slice(
      0,
      MAX_HISTORY_ITEMS,
    );
    void persistHistory(historyList.value);
  }

  function clearHistory(): void {
    historyList.value = [];
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    }
    catch (e: unknown) {
      logger.warn('translator', '清空翻译历史 localStorage 失败', e);
    }
    void database.remove(HISTORY_DB_KEY).catch((e: unknown) => {
      logger.debug('translator', '清空翻译历史数据库失败', e);
    });
  }

  function restoreHistory(item: HistoryItem): void {
    input.value = item.sourceText;
    result.value = item.resultText;
    showHistoryDrawer.value = false;
  }

  return {
    historyList,
    showHistoryDrawer,
    loadHistory: () => {
      void loadHistory();
    },
    saveToHistory,
    clearHistory,
    restoreHistory,
  };
}
