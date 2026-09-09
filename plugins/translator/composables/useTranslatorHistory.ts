// @author ixxxxoooo
// 翻译助手 — 历史记录管理

import type { ComputedRef, Ref } from 'vue';
import type { HistoryItem } from '../types';
import { ref } from 'vue';
import { logger } from '@/utils/logger';

const HISTORY_STORAGE_KEY = 'fasty_translation_history';
const MAX_HISTORY_ITEMS = 20;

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

export function useTranslatorHistory(options: UseTranslatorHistoryOptions): UseTranslatorHistoryReturn {
  const { effectiveSource, effectiveTarget, t, input, result } = options;

  const historyList = ref<HistoryItem[]>([]);
  const showHistoryDrawer = ref(false);

  function loadHistory(): void {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) {
        historyList.value = JSON.parse(raw) as HistoryItem[];
      }
    }
    catch (e) {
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
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(historyList.value));
    }
    catch (e) {
      logger.warn('translator', '保存翻译历史失败', e);
    }
  }

  function clearHistory(): void {
    historyList.value = [];
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    }
    catch (e) {
      logger.warn('translator', '清空翻译历史失败', e);
    }
  }

  function restoreHistory(item: HistoryItem): void {
    input.value = item.sourceText;
    result.value = item.resultText;
    showHistoryDrawer.value = false;
  }

  return {
    historyList,
    showHistoryDrawer,
    loadHistory,
    saveToHistory,
    clearHistory,
    restoreHistory,
  };
}
