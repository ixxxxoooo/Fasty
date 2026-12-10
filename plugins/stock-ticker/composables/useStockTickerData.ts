// @author ixxxxoooo
// 股票盯盘插件 — 股票数据获取与自动刷新

import type { ComputedRef, Ref } from 'vue';
import type { StockItem, StockQuote } from '../types';
import { reactive, ref, shallowRef, watch } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { HISTORY_MAX_POINTS } from '../constants';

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
  fetchQuotes: () => Promise<void>
  startAutoRefresh: () => void
  stopAutoRefresh: () => void
}

export function useStockTickerData(options: UseStockTickerDataOptions): UseStockTickerDataReturn {
  const { stocks, actualInterval, isRefreshing, countdown, formatVolume, formatChange, formatPrice, t } = options;

  const quotes = reactive<Record<string, StockQuote>>({});
  const lastRefreshTime = ref('');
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
   * 批量获取实时行情（东方财富 push2 API）
   *
   * 接口: https://push2.eastmoney.com/api/qt/ulist.np/get
   * 参数:
   *   fltt=2     — 数据已除以 100（直接可用）
   *   fields     — 请求字段
   *   secids     — 证券 ID 列表（market.code）
   *
   * 字段说明:
   *   f2=现价, f3=涨跌幅%, f4=涨跌额, f5=成交量(手),
   *   f12=代码, f14=名称, f15=最高, f16=最低, f17=今开, f18=昨收
   */
  async function fetchQuotes(): Promise<void> {
    if (stocks.value.length === 0)
      return;
    isRefreshing.value = true;
    try {
      const secids = stocks.value.map(s => `${s.market}.${s.code}`).join(',');
      const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f2,f3,f4,f5,f12,f14,f15,f16,f17,f18&secids=${secids}`;
      const resp = await fasty.httpRequest({ url, method: 'GET', timeout: 10000 });

      if (resp.status === 200) {
        const data = JSON.parse(resp.body) as {
          data?: { diff?: Array<Record<string, number | string>> }
        };
        if (data?.data?.diff) {
          for (const item of data.data.diff) {
            const code = String(item.f12);
            quotes[code] = {
              code,
              name: String(item.f14 ?? '--'),
              price: Number(item.f2 ?? 0),
              change: Number(item.f4 ?? 0),
              changePercent: Number(item.f3 ?? 0),
              open: Number(item.f17 ?? 0),
              high: Number(item.f15 ?? 0),
              low: Number(item.f16 ?? 0),
              preClose: Number(item.f18 ?? 0),
              volume: formatVolume(item.f5 != null ? Number(item.f5) : null),
              loaded: true,
            };
            appendHistory(code, quotes[code].price, quotes[code].preClose);
          }
        }
      }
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
    fetchQuotes,
    startAutoRefresh,
    stopAutoRefresh,
  };
}
