<!-- @author ixxxxoooo -->
<!-- 股票盯盘 — 设置面板 -->
<script setup lang="ts">
const refreshInterval = defineModel<number>('refreshInterval', { required: true });
const opacity = defineModel<number>('opacity', { required: true });
const miniWindow = defineModel<boolean>('miniWindow', { required: true });
</script>

<template>
  <div class="settings-panel">
    <div class="setting-row">
      <span class="setting-label">{{ $t('stock.refreshInterval') }}</span>
      <input v-model.number="refreshInterval" type="number" min="3" max="60" class="setting-input">
      <span class="setting-unit">{{ $t('stock.seconds') }}</span>
      <span class="setting-note">{{ $t('stock.nonTradingNote') }}</span>
    </div>
    <div class="setting-row">
      <span class="setting-label">{{ $t('stock.windowOpacity') }}</span>
      <input v-model.number="opacity" type="range" min="30" max="100" class="setting-slider">
      <span class="setting-val">{{ opacity }}%</span>
    </div>
    <div class="setting-row">
      <span class="setting-label">{{ $t('stock.miniWindow') }}</span>
      <label class="setting-toggle">
        <input v-model="miniWindow" type="checkbox">
        <span class="setting-note">{{ $t('stock.miniWindowHint') }}</span>
      </label>
    </div>
    <div class="setting-hint">
      {{ $t('stock.detachHint') }}
    </div>
  </div>
</template>

<style scoped src="../StockTicker.css"></style>
