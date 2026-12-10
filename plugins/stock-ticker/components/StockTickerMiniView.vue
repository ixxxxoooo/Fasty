<!-- @author ixxxxoooo -->
<!-- 股票盯盘 — 迷你模式（分离小窗，对应原型 .stk-pop：左名称 + 代码，右价格 + 涨跌幅） -->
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
  changeColor: (pct: number) => string
  formatPrice: (p: number) => string
  formatChange: (pct: number) => string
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

    <div v-if="stocks.length > 0" class="mini-list pl-list">
      <div v-for="stock in stocks" :key="`${stock.market}.${stock.code}`" class="pl-item mini-item">
        <div class="mini-meta">
          <span class="mini-name">{{ quotes[stock.code]?.name ?? stock.name }}</span>
          <span class="mini-code">{{ stock.code }}</span>
        </div>
        <div
          class="mini-px"
          :style="{ color: quotes[stock.code]?.loaded ? changeColor(quotes[stock.code].changePercent) : '' }"
        >
          <b>{{ quotes[stock.code]?.loaded ? formatPrice(quotes[stock.code].price) : '--' }}</b>
          <small>{{ quotes[stock.code]?.loaded ? formatChange(quotes[stock.code].changePercent) : '--%' }}</small>
        </div>
      </div>
    </div>

    <div v-else class="mini-empty">
      {{ $t('stock.noWatchlist') }}
    </div>
  </div>
</template>

<style scoped src="../StockTicker.css"></style>
