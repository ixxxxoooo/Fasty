// @author ixxxxoooo
// 股票盯盘插件 — 自选股列表管理

import type { Ref } from 'vue';
import type { StockItem, StockQuote, SuggestItem } from '../types';
import { fasty } from '@/services/fasty-api';

export interface UseStockTickerWatchlistOptions {
  stocks: Ref<StockItem[]>
  quotes: Record<string, StockQuote>
  onStockAdded: () => void
  t: (key: string) => string
}

export interface UseStockTickerWatchlistReturn {
  getDefaultIndices: () => StockItem[]
  addStock: (item: SuggestItem, clearSearch: () => void) => void
  removeStock: (idx: number) => void
  isStockAdded: (code: string, market: number) => boolean
  setAlertThreshold: (idx: number, threshold: number | undefined) => void
}

export function useStockTickerWatchlist(options: UseStockTickerWatchlistOptions): UseStockTickerWatchlistReturn {
  const { stocks, quotes, onStockAdded, t } = options;

  /**
   * 默认内置指数 — 首次使用时自动添加
   * 包含 A 股四大核心指数
   */
  function getDefaultIndices(): StockItem[] {
    return [
      { code: '000001', market: 1, name: t('stock.indexSSE'), builtin: true },
      { code: '399001', market: 0, name: t('stock.indexSZSE'), builtin: true },
      { code: '399006', market: 0, name: t('stock.indexChiNext'), builtin: true },
      { code: '000688', market: 1, name: t('stock.indexSTAR50'), builtin: true },
    ];
  }

  /** 添加自选股 */
  function addStock(item: SuggestItem, clearSearch: () => void): void {
    if (stocks.value.some(s => s.code === item.code && s.market === item.market))
      return;
    stocks.value.push({ code: item.code, market: item.market, name: item.name });
    clearSearch();
    void fasty.setSubInputValue('');
    onStockAdded();
  }

  /** 删除自选股 */
  function removeStock(idx: number): void {
    const removed = stocks.value.splice(idx, 1);
    if (removed.length > 0)
      delete quotes[removed[0].code];
  }

  /** 检查股票是否已在自选列表中 */
  function isStockAdded(code: string, market: number): boolean {
    return stocks.value.some(s => s.code === code && s.market === market);
  }

  /** 设置股票告警阈值 */
  function setAlertThreshold(idx: number, threshold: number | undefined): void {
    stocks.value[idx].alertThreshold = threshold;
    stocks.value[idx].alerted = false;
  }

  return {
    getDefaultIndices,
    addStock,
    removeStock,
    isStockAdded,
    setAlertThreshold,
  };
}
