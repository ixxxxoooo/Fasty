// @author ixxxxoooo
// 股票盯盘插件 — 设置管理与数据持久化

import type { Ref } from 'vue';
import type { StockItem } from '../types';
import { onUnmounted, ref, watch } from 'vue';
import { DEFAULT_DEBOUNCE_MS } from '@/utils/constants';

export interface UseStockTickerSettingsReturn {
  refreshInterval: Ref<number>
  opacity: Ref<number>
  miniWindow: Ref<boolean>
  /** 涨跌配色：true=红涨绿跌（A 股习惯），false=绿涨红跌 */
  redUp: Ref<boolean>
  showSettings: Ref<boolean>
  initialized: Ref<boolean>
  restoreFromPluginData: (stocks: Ref<StockItem[]>, getDefaultIndices: () => StockItem[]) => void
  setupPersistence: (stocks: Ref<StockItem[]>) => void
}

export function useStockTickerSettings(pluginData: Record<string, unknown>): UseStockTickerSettingsReturn {
  const refreshInterval = ref(5);
  const opacity = ref(90);
  const miniWindow = ref(true);
  const redUp = ref(true);
  const showSettings = ref(false);
  const initialized = ref(false);

  /**
   * 从 pluginData 恢复数据
   * 首次使用（无持久化数据）时填充默认指数
   */
  function restoreFromPluginData(stocks: Ref<StockItem[]>, getDefaultIndices: () => StockItem[]): void {
    const savedStocks = pluginData.stocks;
    if (Array.isArray(savedStocks) && savedStocks.length > 0) {
      stocks.value = savedStocks as StockItem[];
    }
    else {
      stocks.value = [...getDefaultIndices()];
    }
    if (typeof pluginData.refreshInterval === 'number') {
      refreshInterval.value = pluginData.refreshInterval;
    }
    if (typeof pluginData.opacity === 'number') {
      opacity.value = pluginData.opacity;
    }
    if (typeof pluginData.miniWindow === 'boolean') {
      miniWindow.value = pluginData.miniWindow;
    }
    if (typeof pluginData.redUp === 'boolean') {
      redUp.value = pluginData.redUp;
    }
    initialized.value = true;
  }

  /** 保存数据到 pluginData（自动持久化） */
  function syncToPluginData(stocks: Ref<StockItem[]>): void {
    if (!initialized.value)
      return;
    pluginData.stocks = stocks.value;
    pluginData.refreshInterval = refreshInterval.value;
    pluginData.opacity = opacity.value;
    pluginData.miniWindow = miniWindow.value;
    pluginData.redUp = redUp.value;
  }

  let syncTimer: ReturnType<typeof setTimeout> | undefined;

  /** 注册 stocks 与设置的自动同步 */
  function setupPersistence(stocks: Ref<StockItem[]>): void {
    watch(
      [stocks, refreshInterval, opacity, miniWindow, redUp],
      () => {
        clearTimeout(syncTimer);
        syncTimer = setTimeout(() => {
          syncToPluginData(stocks);
        }, DEFAULT_DEBOUNCE_MS);
      },
      { deep: true },
    );
  }

  onUnmounted(() => {
    clearTimeout(syncTimer);
  });

  return {
    refreshInterval,
    opacity,
    miniWindow,
    redUp,
    showSettings,
    initialized,
    restoreFromPluginData,
    setupPersistence,
  };
}
