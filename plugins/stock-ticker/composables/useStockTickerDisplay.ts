// @author ixxxxoooo
// 股票盯盘插件 — 展示逻辑（涨跌颜色、格式化、交易时段）

import type { ComputedRef, Ref } from 'vue';
import { computed } from 'vue';

export interface UseStockTickerDisplayOptions {
  refreshInterval: Ref<number>
  opacity: Ref<number>
  isStandalone: Ref<boolean>
  isRefreshing: Ref<boolean>
  countdown: Ref<number>
  t: (key: string, params?: Record<string, unknown>) => string
}

export interface UseStockTickerDisplayReturn {
  isTradingHours: ComputedRef<boolean>
  actualInterval: ComputedRef<number>
  opacityStyle: ComputedRef<Record<string, string | number>>
  refreshStatusText: ComputedRef<string>
  changeColor: (pct: number) => string
  formatChange: (pct: number) => string
  formatPrice: (p: number) => string
  formatVolume: (vol: number | null) => string
  getChangeBackground: (pct: number, mode: 'mini' | 'manage') => string
}

export function useStockTickerDisplay(options: UseStockTickerDisplayOptions): UseStockTickerDisplayReturn {
  const { refreshInterval, opacity, isStandalone, isRefreshing, countdown, t } = options;

  /** 是否为交易时段（粗略判断，含集合竞价） */
  const isTradingHours = computed(() => {
    const now = new Date();
    const day = now.getDay();
    if (day === 0 || day === 6)
      return false;
    const minutes = now.getHours() * 60 + now.getMinutes();
    // 9:15-11:30 集合竞价+上午盘, 13:00-15:00 下午盘
    return (minutes >= 555 && minutes <= 690) || (minutes >= 780 && minutes <= 900);
  });

  /**
   * 当前实际刷新间隔（秒）
   * - 交易时段：用户配置值（默认 5s）
   * - 非交易时段：60s（节省流量和 API 调用）
   */
  const actualInterval = computed(() => (isTradingHours.value ? refreshInterval.value : 60));

  /** 小窗透明度 CSS */
  const opacityStyle = computed<Record<string, string | number>>(() => {
    const style: Record<string, string | number> = {};
    if (isStandalone.value)
      style.opacity = opacity.value / 100;
    return style;
  });

  /** 刷新状态文案 */
  const refreshStatusText = computed(() => {
    if (isRefreshing.value)
      return t('stock.refreshing');
    if (countdown.value > 0)
      return t('stock.refreshCountdown', { countdown: countdown.value });
    return t('stock.refreshEvery', { interval: actualInterval.value });
  });

  /** 涨跌颜色（A 股：红涨绿跌） */
  function changeColor(pct: number): string {
    if (pct > 0)
      return '#ee3b3b';
    if (pct < 0)
      return '#00b578';
    return 'var(--color-text-secondary)';
  }

  /** 涨跌幅文本 */
  function formatChange(pct: number): string {
    if (pct > 0)
      return `+${pct.toFixed(2)}%`;
    return `${pct.toFixed(2)}%`;
  }

  /** 价格文本 */
  function formatPrice(p: number): string {
    return p.toFixed(2);
  }

  /** 格式化成交量 */
  function formatVolume(vol: number | null): string {
    if (!vol)
      return '--';
    if (vol >= 10000_0000)
      return (vol / 10000_0000).toFixed(2) + t('stock.volumeYi');
    if (vol >= 10000)
      return (vol / 10000).toFixed(1) + t('stock.volumeWan');
    return String(vol);
  }

  /** 涨跌幅背景色 */
  function getChangeBackground(pct: number, mode: 'mini' | 'manage'): string {
    if (pct > 0)
      return mode === 'mini' ? 'rgba(238,59,59,0.12)' : 'rgba(238,59,59,0.1)';
    if (pct < 0)
      return mode === 'mini' ? 'rgba(0,181,120,0.12)' : 'rgba(0,181,120,0.1)';
    return mode === 'mini' ? 'var(--color-bg-secondary)' : '';
  }

  return {
    isTradingHours,
    actualInterval,
    opacityStyle,
    refreshStatusText,
    changeColor,
    formatChange,
    formatPrice,
    formatVolume,
    getChangeBackground,
  };
}
