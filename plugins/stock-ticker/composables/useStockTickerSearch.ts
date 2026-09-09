// @author ixxxxoooo
// 股票盯盘插件 — 股票搜索

import type { Ref } from 'vue';
import type { SuggestItem } from '../types';
import { ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

export interface UseStockTickerSearchReturn {
  searchQuery: Ref<string>
  searchResults: Ref<SuggestItem[]>
  onSearchInput: () => void
  clearSearch: () => void
  cleanupSearchTimer: () => void
}

export function useStockTickerSearch(t: (key: string) => string): UseStockTickerSearchReturn {
  const searchQuery = ref('');
  const searchResults = ref<SuggestItem[]>([]);
  let searchTimer: ReturnType<typeof setTimeout> | null = null;

  interface EastMoneySuggestResponse {
    QuotationCodeTable?: {
      Data?: Array<{
        Code: string
        Name: string
        MktNum: string
        SecurityTypeName?: string
      }>
    }
  }

  /** 解析东方财富搜索 API 响应为建议列表 */
  function parseSuggestItems(data: EastMoneySuggestResponse): SuggestItem[] {
    const rows = data?.QuotationCodeTable?.Data;
    if (!rows)
      return [];

    const list: SuggestItem[] = [];
    for (const item of rows) {
      if (item.MktNum !== '1' && item.MktNum !== '0')
        continue;
      list.push({
        code: item.Code,
        name: item.Name,
        market: Number(item.MktNum),
        type: item.SecurityTypeName ?? t('stock.stockType'),
      });
    }
    return list;
  }

  /** 搜索股票（东方财富搜索 API） */
  async function searchStock(): Promise<void> {
    const q = searchQuery.value.trim();
    if (!q) {
      searchResults.value = [];
      return;
    }
    try {
      const url = `https://searchapi.eastmoney.com/api/suggest/get?input=${encodeURIComponent(q)}&type=14&token=D43BF722C8E33BDC906FB84D85E326E8&count=8`;
      const resp = await fasty.httpRequest({ url, method: 'GET', timeout: 8000 });
      if (resp.status !== 200)
        return;

      const data = JSON.parse(resp.body) as EastMoneySuggestResponse;
      searchResults.value = parseSuggestItems(data);
    }
    catch (e: unknown) {
      logger.error('stock-ticker', '搜索股票失败', e);
    }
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
