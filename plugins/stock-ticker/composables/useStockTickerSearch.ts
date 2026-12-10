// @author ixxxxoooo
// 股票盯盘插件 — 股票搜索

import type { Ref } from 'vue';
import type { SuggestItem } from '../types';
import { ref } from 'vue';
import { searchStocks } from '../stockSources';

export interface UseStockTickerSearchReturn {
  searchQuery: Ref<string>
  searchResults: Ref<SuggestItem[]>
  onSearchInput: () => void
  clearSearch: () => void
  cleanupSearchTimer: () => void
}

export function useStockTickerSearch(): UseStockTickerSearchReturn {
  const searchQuery = ref('');
  const searchResults = ref<SuggestItem[]>([]);
  let searchTimer: ReturnType<typeof setTimeout> | null = null;

  /** 搜索股票（腾讯为主，新浪备用） */
  async function searchStock(): Promise<void> {
    const q = searchQuery.value.trim();
    if (!q) {
      searchResults.value = [];
      return;
    }
    searchResults.value = await searchStocks(q);
  }

  /** 防抖搜索 */
  function onSearchInput(): void {
    if (searchTimer)
      clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      void searchStock();
    }, 300);
  }

  function clearSearch(): void {
    searchQuery.value = '';
    searchResults.value = [];
  }

  function cleanupSearchTimer(): void {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
  }

  return {
    searchQuery,
    searchResults,
    onSearchInput,
    clearSearch,
    cleanupSearchTimer,
  };
}
