<!-- @author ixxxxoooo -->
<!-- 股票盯盘插件 — 管理模式（主窗口）+ 迷你模式（分离小窗） -->
<script setup lang="ts">
import type { StockItem } from './types';
import { inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { getCurrent } from '@/composables/usePluginWindow';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import StockTickerManageView from './components/StockTickerManageView.vue';
import StockTickerMiniView from './components/StockTickerMiniView.vue';
import { useStockIntraday } from './composables/useStockIntraday';
import { useStockTickerData } from './composables/useStockTickerData';
import { useStockTickerDisplay } from './composables/useStockTickerDisplay';
import { useStockTickerSearch } from './composables/useStockTickerSearch';
import { useStockTickerSettings } from './composables/useStockTickerSettings';
import { useStockTickerWatchlist } from './composables/useStockTickerWatchlist';

const { t } = useI18n();

const pluginData = inject<Record<string, unknown>>('pluginData', {});
const isMounted = ref(false);
const isStandalone = ref(false);
const isRefreshing = ref(false);
const countdown = ref(0);
const stocks = ref<StockItem[]>([]);

/** 子输入框取消监听函数 */
let subInputUnlisten: (() => void) | null = null;

const { refreshInterval, opacity, miniWindow, redUp, showSettings, restoreFromPluginData, setupPersistence }
  = useStockTickerSettings(pluginData);

const {
  isTradingHours,
  actualInterval,
  opacityStyle,
  refreshStatusText,
  changeColor,
  formatChange,
  formatPrice,
  formatVolume,
} = useStockTickerDisplay({
  refreshInterval,
  redUp,
  opacity,
  isStandalone,
  isRefreshing,
  countdown,
  t,
});

const { quotes, lastRefreshTime, fetchQuotes, startAutoRefresh, stopAutoRefresh } = useStockTickerData({
  stocks,
  actualInterval,
  isRefreshing,
  countdown,
  formatVolume,
  formatChange,
  formatPrice,
  t,
});

const { intraday, refreshIntraday } = useStockIntraday();

// 每次行情刷新后顺带刷新分时（内部按代码节流）；迷你小窗不展示分时图，无需请求
watch(lastRefreshTime, () => {
  if (!isStandalone.value)
    void refreshIntraday(stocks.value);
});

const { getDefaultIndices, addStock, removeStock, isStockAdded, setAlertThreshold } = useStockTickerWatchlist({
  stocks,
  quotes,
  onStockAdded: () => {
    void fetchQuotes();
  },
  t,
});

const { searchQuery, searchResults, onSearchInput, clearSearch, cleanupSearchTimer } = useStockTickerSearch();

/** 从迷你小窗返回主窗口的插件页面 */
async function returnToMainWindow(): Promise<void> {
  try {
    await fasty.emitFastyEvent('navigate', 'plugin:stock-ticker?manage=1');
    await fasty.showMainWindow();
    const win = getCurrent();
    await win.close();
  }
  catch (e: unknown) {
    logger.error('stock-ticker', '返回主窗口失败', e);
  }
}

function handleSelectSearch(item: Parameters<typeof addStock>[0]): void {
  addStock(item, clearSearch);
}

onMounted(async () => {
  isMounted.value = true;
  try {
    const win = getCurrent();
    isStandalone.value = win.label !== 'launcher';
  }
  catch (e: unknown) {
    logger.debug('stock-ticker', '检测独立窗口失败', e);
    isStandalone.value = false;
  }

  restoreFromPluginData(stocks, getDefaultIndices);
  setupPersistence(stocks);

  if (!isStandalone.value) {
    subInputUnlisten = await fasty.setSubInput(
      ({ text }) => {
        searchQuery.value = text;
        onSearchInput();
      },
      t('stock.searchPlaceholder'),
      true,
    );
  }

  if (stocks.value.length > 0) {
    startAutoRefresh();
  }
});

onUnmounted(() => {
  stopAutoRefresh();
  cleanupSearchTimer();
  if (subInputUnlisten)
    subInputUnlisten();
  void fasty.removeSubInput();
});
</script>

<template>
  <StockTickerMiniView
    v-if="isStandalone"
    :is-mounted="isMounted"
    :opacity-style="opacityStyle"
    :refresh-status-text="refreshStatusText"
    :is-refreshing="isRefreshing"
    :stocks="stocks"
    :quotes="quotes"
    :change-color="changeColor"
    :format-price="formatPrice"
    :format-change="formatChange"
    @refresh="fetchQuotes"
    @return-to-main="returnToMainWindow"
  />

  <StockTickerManageView
    v-else
    :search-results="searchResults"
    :stocks="stocks"
    :quotes="quotes"
    :intraday="intraday"
    :red-up="redUp"
    :refresh-status-text="refreshStatusText"
    :is-refreshing="isRefreshing"
    :show-settings="showSettings"
    :refresh-interval="refreshInterval"
    :opacity="opacity"
    :mini-window="miniWindow"
    :is-trading-hours="isTradingHours"
    :is-stock-added="isStockAdded"
    :change-color="changeColor"
    :format-price="formatPrice"
    :format-change="formatChange"
    @select-search="handleSelectSearch"
    @refresh="fetchQuotes"
    @toggle-settings="showSettings = !showSettings"
    @remove-stock="removeStock"
    @set-alert-threshold="setAlertThreshold"
    @update:refresh-interval="refreshInterval = $event"
    @update:opacity="opacity = $event"
    @update:mini-window="miniWindow = $event"
    @update:red-up="redUp = $event"
  />
</template>
