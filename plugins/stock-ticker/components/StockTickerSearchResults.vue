<!-- @author ixxxxoooo -->
<!-- 股票盯盘 — 搜索建议浮层 -->
<script setup lang="ts">
import type { SuggestItem } from '../types';
import { Plus } from 'lucide-vue-next';

defineProps<{
  searchResults: SuggestItem[]
  isStockAdded: (code: string, market: number) => boolean
}>();

const emit = defineEmits<{
  select: [item: SuggestItem]
}>();
</script>

<template>
  <div v-if="searchResults.length > 0" class="search-section">
    <div class="search-results">
      <div
        v-for="item in searchResults"
        :key="`${item.market}.${item.code}`"
        class="search-item"
        :class="{ 'is-added': isStockAdded(item.code, item.market) }"
        @click="emit('select', item)"
      >
        <div class="search-item-left">
          <span class="search-code">{{ item.code }}</span>
          <span class="search-name">{{ item.name }}</span>
        </div>
        <span class="search-type">{{ item.type }}</span>
        <span class="search-market">{{
          item.market === 1 ? $t('stock.marketShanghai') : $t('stock.marketShenzhen')
        }}</span>
        <span v-if="isStockAdded(item.code, item.market)" class="added-label">{{ $t('stock.added') }}</span>
        <Plus v-else :size="14" class="add-icon" />
      </div>
    </div>
  </div>
</template>

<style scoped src="../StockTicker.css"></style>
