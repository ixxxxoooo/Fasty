<!-- @author ixxxxoooo -->
<!-- 股票盯盘 — 管理模式（主窗口） -->
<script setup lang="ts">
import type { StockItem, StockQuote, SuggestItem } from '../types';
import StockTickerSearchResults from './StockTickerSearchResults.vue';
import StockTickerWatchlist from './StockTickerWatchlist.vue';

defineProps<{
  searchResults: SuggestItem[]
  stocks: StockItem[]
  quotes: Record<string, StockQuote>
  history: Record<string, number[]>
  redUp: boolean
  refreshStatusText: string
  isRefreshing: boolean
  showSettings: boolean
  refreshInterval: number
  opacity: number
  miniWindow: boolean
  isTradingHours: boolean
  isStockAdded: (code: string, market: number) => boolean
  changeColor: (pct: number) => string
  formatPrice: (p: number) => string
  formatChange: (pct: number) => string
  getChangeBackground: (pct: number, mode: 'mini' | 'manage') => string
}>();

const emit = defineEmits<{
  'selectSearch': [item: SuggestItem]
  'refresh': []
  'toggleSettings': []
  'removeStock': [idx: number]
  'setAlertThreshold': [idx: number, threshold: number | undefined]
  'update:refreshInterval': [value: number]
  'update:opacity': [value: number]
  'update:miniWindow': [value: boolean]
  'update:redUp': [value: boolean]
}>();
</script>

<template>
  <div class="manage-root">
    <StockTickerSearchResults
      :search-results="searchResults"
      :is-stock-added="isStockAdded"
      @select="emit('selectSearch', $event)"
    />

    <StockTickerWatchlist
      :stocks="stocks"
      :quotes="quotes"
      :history="history"
      :red-up="redUp"
      :is-trading-hours="isTradingHours"
      :refresh-status-text="refreshStatusText"
      :is-refreshing="isRefreshing"
      :show-settings="showSettings"
      :refresh-interval="refreshInterval"
      :opacity="opacity"
      :mini-window="miniWindow"
      :change-color="changeColor"
      :format-price="formatPrice"
      :format-change="formatChange"
      :get-change-background="getChangeBackground"
      @refresh="emit('refresh')"
      @toggle-settings="emit('toggleSettings')"
      @remove-stock="emit('removeStock', $event)"
      @set-alert-threshold="(idx, threshold) => emit('setAlertThreshold', idx, threshold)"
      @update:refresh-interval="emit('update:refreshInterval', $event)"
      @update:opacity="emit('update:opacity', $event)"
      @update:mini-window="emit('update:miniWindow', $event)"
      @update:red-up="emit('update:redUp', $event)"
    />
  </div>
</template>

<style scoped src="../StockTicker.css"></style>
