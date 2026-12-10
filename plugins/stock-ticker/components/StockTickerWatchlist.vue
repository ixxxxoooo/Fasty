<!-- @author ixxxxoooo -->
<!-- 股票盯盘 — 自选股列表（管理模式，对应原型：工具栏 + 行内走势线） -->
<script setup lang="ts">
import type { IntradaySeries, StockItem, StockQuote } from '../types';
import { Bell, RefreshCw, Settings2, Trash2, TrendingUp } from 'lucide-vue-next';
import StockIntradayChart from './StockIntradayChart.vue';
import StockTickerSettingsPanel from './StockTickerSettingsPanel.vue';

defineProps<{
  stocks: StockItem[]
  quotes: Record<string, StockQuote>
  intraday: Record<string, IntradaySeries>
  redUp: boolean
  isTradingHours: boolean
  refreshStatusText: string
  isRefreshing: boolean
  showSettings: boolean
  refreshInterval: number
  opacity: number
  miniWindow: boolean
  changeColor: (pct: number) => string
  formatPrice: (p: number) => string
  formatChange: (pct: number) => string
}>();

const emit = defineEmits<{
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
  <div class="stock-list">
    <div class="pl-toolbar">
      <div class="pl-seg">
        <button type="button" :class="{ on: redUp }" @click="emit('update:redUp', true)">
          {{ $t('stock.redUp') }}
        </button>
        <button type="button" :class="{ on: !redUp }" @click="emit('update:redUp', false)">
          {{ $t('stock.greenUp') }}
        </button>
      </div>
      <span class="pl-grow" />
      <span class="pl-chip" :class="isTradingHours ? 'ok' : ''">
        {{ isTradingHours ? $t('stock.trading') : $t('stock.marketClosed') }} · {{ refreshStatusText }}
      </span>
      <button type="button" class="pl-ibtn" :title="$t('stock.manualRefresh')" @click="emit('refresh')">
        <RefreshCw :size="14" :class="{ spin: isRefreshing }" />
      </button>
      <button
        type="button"
        class="pl-ibtn"
        :class="{ ok: showSettings }"
        :title="$t('stock.settings')"
        @click="emit('toggleSettings')"
      >
        <Settings2 :size="14" />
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

    <div v-if="stocks.length > 0" class="stock-rows pl-list">
      <div v-for="(stock, idx) in stocks" :key="`${stock.market}.${stock.code}`" class="pl-item stock-row">
        <div class="sr-name">
          <div class="sr-name-row">
            <span class="sr-stockname">{{ quotes[stock.code]?.name ?? stock.name }}</span>
            <span v-if="stock.builtin" class="sr-tag">{{ $t('stock.indexTag') }}</span>
          </div>
          <span class="sr-code">{{ stock.code }}</span>
        </div>
        <div class="sr-spark">
          <StockIntradayChart
            :series="intraday[stock.code]"
            :pre-close="quotes[stock.code]?.preClose ?? 0"
            :color="
              quotes[stock.code]?.loaded ? changeColor(quotes[stock.code].changePercent) : 'var(--color-text-tertiary)'
            "
          />
        </div>
        <div class="sr-quote">
          <b :style="{ color: quotes[stock.code]?.loaded ? changeColor(quotes[stock.code].changePercent) : '' }">
            {{ quotes[stock.code]?.loaded ? formatPrice(quotes[stock.code].price) : '--' }}
          </b>
          <small :style="{ color: quotes[stock.code]?.loaded ? changeColor(quotes[stock.code].changePercent) : '' }">
            {{ quotes[stock.code]?.loaded ? formatChange(quotes[stock.code].changePercent) : '--%' }}
          </small>
        </div>
        <div class="sr-ops">
          <button
            type="button"
            class="sr-op sr-alert"
            :class="{ active: stock.alertThreshold }"
            :title="
              stock.alertThreshold
                ? $t('stock.alertThresholdSet', { threshold: stock.alertThreshold })
                : $t('stock.alertThresholdUnset')
            "
            @click="emit('setAlertThreshold', idx, stock.alertThreshold ? undefined : 5)"
          >
            <Bell :size="13" />
          </button>
          <button type="button" class="sr-op sr-del" :title="$t('stock.delete')" @click="emit('removeStock', idx)">
            <Trash2 :size="13" />
          </button>
        </div>
      </div>
    </div>

    <div v-else class="empty-state">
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
