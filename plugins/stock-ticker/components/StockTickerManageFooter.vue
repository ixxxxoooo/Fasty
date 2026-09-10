<!-- @author ixxxxoooo -->
<!-- 股票盯盘 — 管理模式底部状态栏 -->
<script setup lang="ts">
defineProps<{
  isTradingHours: boolean
  lastRefreshTime: string
  refreshInterval: number
}>();
</script>

<template>
  <div class="manage-footer">
    <span v-if="!isTradingHours" class="status closed">{{ $t('stock.marketClosed') }}</span>
    <span v-else class="status trading">{{ $t('stock.trading') }}</span>
    <span v-if="lastRefreshTime" class="last-refresh">{{ lastRefreshTime }} {{ $t('stock.updated') }}</span>
    <span class="interval-hint">
      {{ isTradingHours ? `${refreshInterval}s` : '60s' }} {{ $t('stock.autoRefresh') }}
    </span>
  </div>
</template>

<style scoped src="../StockTicker.css"></style>
