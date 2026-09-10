<!-- @author ixxxxoooo -->
<!-- 股票盯盘 — 自选股列表（管理模式） -->
<script setup lang="ts">
import type { StockItem, StockQuote } from '../types';
import { Bell, RefreshCw, Settings2, Trash2, TrendingUp } from 'lucide-vue-next';
import StockTickerSettingsPanel from './StockTickerSettingsPanel.vue';

defineProps<{
  stocks: StockItem[]
  quotes: Record<string, StockQuote>
  refreshStatusText: string
  isRefreshing: boolean
  showSettings: boolean
  refreshInterval: number
  opacity: number
  miniWindow: boolean
  changeColor: (pct: number) => string
  formatPrice: (p: number) => string
  formatChange: (pct: number) => string
  getChangeBackground: (pct: number, mode: 'mini' | 'manage') => string
}>();

const emit = defineEmits<{
  'refresh': []
  'toggleSettings': []
  'removeStock': [idx: number]
  'setAlertThreshold': [idx: number, threshold: number | undefined]
  'update:refreshInterval': [value: number]
  'update:opacity': [value: number]
  'update:miniWindow': [value: boolean]
}>();
</script>

<template>
  <div class="stock-list">
    <div class="list-header">
      <span class="lh-title">{{ $t('stock.watchlist') }}</span>
      <span class="lh-count">{{ $t('stock.countSuffix', { n: stocks.length }) }}</span>
      <span class="lh-refresh-status">{{ refreshStatusText }}</span>
      <button class="lh-btn" :title="$t('stock.manualRefresh')" @click="emit('refresh')">
        <RefreshCw :size="13" :class="{ spin: isRefreshing }" />
      </button>
      <button
        class="lh-btn"
        :class="{ active: showSettings }"
        :title="$t('stock.settings')"
        @click="emit('toggleSettings')"
      >
        <Settings2 :size="13" />
      </button>
    </div>

    <StockTickerSettingsPanel
      v-if="showSettings"
      :refresh-interval="refreshInterval"
      :opacity="opacity"
      :mini-window="miniWindow"
      @update:refresh-interval="emit('update:refreshInterval', $event)"
      @update:opacity="emit('update:opacity', $event)"
      @update:mini-window="emit('update:miniWindow', $event)"
    />

    <div v-if="stocks.length > 0" class="table-header">
      <span class="th-name">{{ $t('stock.name') }}</span>
      <span class="th-price">{{ $t('stock.currentPrice') }}</span>
      <span class="th-change">{{ $t('stock.changePercent') }}</span>
      <span class="th-op" />
    </div>

    <div v-for="(stock, idx) in stocks" :key="`${stock.market}.${stock.code}`" class="stock-row">
      <div class="sr-name">
        <div class="sr-name-row">
          <span class="sr-stockname">{{ quotes[stock.code]?.name ?? stock.name }}</span>
          <span v-if="stock.builtin" class="sr-tag">{{ $t('stock.indexTag') }}</span>
        </div>
        <span class="sr-code">{{ stock.code }}</span>
      </div>
      <span
        class="sr-price"
        :style="{ color: quotes[stock.code]?.loaded ? changeColor(quotes[stock.code].changePercent) : '' }"
      >
        {{ quotes[stock.code]?.loaded ? formatPrice(quotes[stock.code].price) : '--' }}
      </span>
      <span
        class="sr-change"
        :style="{
          color: quotes[stock.code]?.loaded ? changeColor(quotes[stock.code].changePercent) : '',
          background: quotes[stock.code]?.loaded ? getChangeBackground(quotes[stock.code].changePercent, 'manage') : '',
        }"
      >
        {{ quotes[stock.code]?.loaded ? formatChange(quotes[stock.code].changePercent) : '--%' }}
      </span>
      <button class="sr-del" :title="$t('stock.delete')" @click="emit('removeStock', idx)">
        <Trash2 :size="12" />
      </button>
      <button
        class="sr-alert"
        :class="{ active: stock.alertThreshold }"
        :title="
          stock.alertThreshold
            ? $t('stock.alertThresholdSet', { threshold: stock.alertThreshold })
            : $t('stock.alertThresholdUnset')
        "
        @click="emit('setAlertThreshold', idx, stock.alertThreshold ? undefined : 5)"
      >
        <Bell :size="12" />
      </button>
    </div>

    <div v-if="stocks.length === 0" class="empty-state">
      <TrendingUp :size="32" class="empty-icon" />
      <p>{{ $t('stock.emptySearchHint') }}</p>
      <p class="empty-hint">
        {{ $t('stock.emptyDetachHint') }}
      </p>
    </div>
  </div>
</template>

<style scoped src="../StockTicker.css"></style>

<style scoped>
.empty-icon {
  color: var(--color-text-tertiary);
}
</style>
