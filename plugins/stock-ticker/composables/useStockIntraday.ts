// @author ixxxxoooo
// 股票盯盘插件 — 分时数据缓存与节流刷新

import type { Ref } from 'vue';
import type { IntradaySeries, StockItem } from '../types';
import { shallowRef } from 'vue';
import { INTRADAY_REFRESH_MS } from '../constants';
import { fetchIntraday } from '../intradayApi';

export interface UseStockIntradayReturn {
  /** 代码 → 最近交易日分时（整体替换，避免深度响应） */
  intraday: Ref<Record<string, IntradaySeries>>
  /** 刷新自选股分时；`force` 为 true 时忽略节流 */
  refreshIntraday: (stocks: StockItem[], force?: boolean) => Promise<void>
}

export function useStockIntraday(): UseStockIntradayReturn {
  const intraday = shallowRef<Record<string, IntradaySeries>>({});
  /** 各代码上次请求时间，用于节流 */
  const lastFetchAt = new Map<string, number>();

  async function refreshIntraday(stocks: StockItem[], force = false): Promise<void> {
    const now = Date.now();
    const due = stocks.filter(s => force || now - (lastFetchAt.get(s.code) ?? 0) >= INTRADAY_REFRESH_MS);
    if (due.length === 0)
      return;
    due.forEach(s => lastFetchAt.set(s.code, now));
    const results = await Promise.all(due.map(async s => [s.code, await fetchIntraday(s)] as const));
    const next = { ...intraday.value };
    for (const [code, series] of results) {
      if (series)
        next[code] = series;
    }
    intraday.value = next;
  }

  return { intraday, refreshIntraday };
}
