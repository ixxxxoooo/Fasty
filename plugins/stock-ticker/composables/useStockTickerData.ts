// @author ixxxxoooo
// 股票盯盘插件 — 股票数据获取与自动刷新

import type { ComputedRef, Ref } from 'vue';
import type { QuoteSource } from '../stockSources';
import type { StockItem, StockQuote } from '../types';
import { reactive, ref, shallowRef, watch } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { HISTORY_MAX_POINTS } from '../constants';
import { fetchQuotesWithFallback } from '../stockSources';

export interface UseStockTickerDataOptions {
  stocks: Ref<StockItem[]>
  actualInterval: ComputedRef<number>
  isRefreshing: Ref<boolean>
  countdown: Ref<number>
  formatVolume: (vol: number | null) => string
  formatChange: (pct: number) => string
  formatPrice: (p: number) => string
  t: (key: string, params?: Record<string, unknown>) => string
}

export interface UseStockTickerDataReturn {
  quotes: Record<string, StockQuote>
  /** 各股票近期价格序列（内存保留，用于迷你走势线） */
  history: Ref<Record<string, number[]>>
  lastRefreshTime: Ref<string>
  /** 最近一次行情来自哪个数据源 */
  dataSource: Ref<QuoteSource | null>
  fetchQuotes: () => Promise<void>
  startAutoRefresh: () => void
  stopAutoRefresh: () => void
}

export function useStockTickerData(options: UseStockTickerDataOptions): UseStockTickerDataReturn {
  const { stocks, actualInterval, isRefreshing, countdown, formatVolume, formatChange, formatPrice, t } = options;

  const quotes = reactive<Record<string, StockQuote>>({});
  const lastRefreshTime = ref('');
  const dataSource = ref<QuoteSource | null>(null);
  const history = shallowRef<Record<string, number[]>>({});

  let refreshTimer: ReturnType<typeof setInterval> | null = null;
  let countdownTimer: ReturnType<typeof setInterval> | null = null;

  /** 追加一个价格点（整体替换，保持 shallowRef 响应） */
  function appendHistory(code: string, price: number, preClose: number): void {
    if (!Number.isFinite(price) || price <= 0)
      return;
    // 首个点以昨收作为起点，使走势线立即有意义
    const prev = history.value[code] ?? (preClose > 0 ? [preClose] : []);
    history.value = { ...history.value, [code]: [...prev, price].slice(-HISTORY_MAX_POINTS) };
  }

  /** 检查价格告警并发送通知 */
  async function checkPriceAlerts(): Promise<void> {
    for (const stock of stocks.value) {
      if (!stock.alertThreshold || stock.alerted)
        continue;
      const q = quotes[stock.code];
      if (!q?.loaded)
        continue;
      const absPct = Math.abs(q.changePercent);
      if (absPct >= stock.alertThreshold) {
        try {
          const direction = q.changePercent > 0 ? t('stock.alertUp') : t('stock.alertDown');
          await fasty.showNotificationWithId(
            t('stock.alertTitle', { name: q.name, direction }),
            t('stock.alertBody', {
              name: q.name,
              code: stock.code,
              change: formatChange(q.changePercent),
              price: formatPrice(q.price),
            }),
            `stock-alert-${stock.code}`,
          );
          stock.alerted = true;
        }
        catch (e: unknown) {
          logger.warn('stock-ticker', '发送价格告警通知失败', e);
        }
      }
    }
  }

  /**
   * 批量获取实时行情（腾讯为主，新浪备用，详见 stockSources.ts）
   */
  async function fetchQuotes(): Promise<void> {
    if (stocks.value.length === 0)
      return;
    isRefreshing.value = true;
    try {
      const { quotes: fetched, source } = await fetchQuotesWithFallback(stocks.value);
      for (const item of fetched) {
        quotes[item.code] = {
          code: item.code,
          name: item.name,
          price: item.price,
          change: item.change,
          changePercent: item.changePercent,
          open: item.open,
          high: item.high,
          low: item.low,
          preClose: item.preClose,
          volume: formatVolume(item.volumeLots || null),
          loaded: true,
        };
        appendHistory(item.code, item.price, item.preClose);
      }
      dataSource.value = source;
      if (fetched.length > 0)
        lastRefreshTime.value = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      await checkPriceAlerts();
    }
    catch (e: unknown) {
      logger.error('stock-ticker', '获取行情失败', e);
    }
    finally {
      isRefreshing.value = false;
    }
  }

  /**
   * 启动自动刷新
   * 同时启动倒计时显示，让用户清楚知道刷新节奏
   */
  function startAutoRefresh(): void {
    stopAutoRefresh();
    void fetchQuotes();
    countdown.value = actualInterval.value;

    refreshTimer = setInterval(() => {
      void fetchQuotes();
      countdown.value = actualInterval.value;
    }, actualInterval.value * 1000);

    countdownTimer = setInterval(() => {
      if (countdown.value > 0)
        countdown.value--;
    }, 1000);
  }

  function stopAutoRefresh(): void {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    countdown.value = 0;
  }

  /** 刷新间隔或交易时段变化时重启定时器 */
  watch(actualInterval, () => {
    if (stocks.value.length > 0)
      startAutoRefresh();
  });

  return {
    quotes,
    history,
    lastRefreshTime,
    dataSource,
    fetchQuotes,
    startAutoRefresh,
    stopAutoRefresh,
  };
}
