<!-- @author ixxxxoooo -->
<!-- 股票盯盘 — 迷你模式（分离小窗） -->
<script setup lang="ts">
import type { StockItem, StockQuote } from '../types';
import { Maximize2, RefreshCw } from 'lucide-vue-next';

defineProps<{
  isMounted: boolean
  opacityStyle: Record<string, string | number>
  refreshStatusText: string
  isRefreshing: boolean
  stocks: StockItem[]
  quotes: Record<string, StockQuote>
  isTradingHours: boolean
  lastRefreshTime: string
  changeColor: (pct: number) => string
  formatPrice: (p: number) => string
  formatChange: (pct: number) => string
  getChangeBackground: (pct: number, mode: 'mini' | 'manage') => string
}>();

const emit = defineEmits<{
  refresh: []
  returnToMain: []
}>();
</script>

<template>
  <div class="mini-root" :style="opacityStyle">
    <Teleport v-if="isMounted" to="#plugin-header-extra">
      <div class="mini-header-extra" data-tauri-drag-region>
        <span class="mini-refresh-hint" data-tauri-drag-region>{{ refreshStatusText }}</span>
        <button class="mini-header-btn" :title="$t('stock.manualRefresh')" @click="emit('refresh')">
          <RefreshCw :size="11" :class="{ spin: isRefreshing }" />
        </button>
        <button class="mini-header-btn" :title="$t('stock.returnToFullUI')" @click="emit('returnToMain')">
          <Maximize2 :size="11" />
        </button>
      </div>
    </Teleport>

    <div class="mini-list">
      <div v-for="stock in stocks" :key="`${stock.market}.${stock.code}`" class="mini-item">
        <span class="mini-name">{{ quotes[stock.code]?.name ?? stock.name }}</span>
        <template v-if="quotes[stock.code]?.loaded">
          <span class="mini-price" :style="{ color: changeColor(quotes[stock.code].changePercent) }">
            {{ formatPrice(quotes[stock.code].price) }}
          </span>
          <span
            class="mini-change"
            :style="{
              color: changeColor(quotes[stock.code].changePercent),
              background: getChangeBackground(quotes[stock.code].changePercent, 'mini'),
            }"
          >
            {{ formatChange(quotes[stock.code].changePercent) }}
          </span>
        </template>
        <template v-else>
          <span class="mini-price loading-placeholder">--</span>
          <span class="mini-change loading-placeholder">--%</span>
        </template>
      </div>

      <div v-if="stocks.length === 0" class="mini-empty">
        {{ $t('stock.noWatchlist') }}
      </div>
    </div>

    <div class="mini-footer" data-tauri-drag-region>
      <span v-if="!isTradingHours" class="mini-status closed">{{ $t('stock.marketClosed') }}</span>
      <span v-else class="mini-status trading">{{ $t('stock.trading') }}</span>
      <span v-if="lastRefreshTime" class="mini-update-time" data-tauri-drag-region>{{ lastRefreshTime }}</span>
    </div>
  </div>
</template>

<style scoped src="../StockTicker.css"></style>
