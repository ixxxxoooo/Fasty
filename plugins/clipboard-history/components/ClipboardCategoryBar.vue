<!-- @author ixxxxoooo -->
<!-- 剪贴板历史 — 分类标签栏与清除按钮 -->
<script setup lang="ts">
import type { Component } from 'vue';
import type { ClipboardCategory } from '@/types';

defineProps<{
  categories: Array<{ key: ClipboardCategory, label: string, icon: Component }>
  activeCategory: ClipboardCategory
  entryCount: number
}>();

const emit = defineEmits<{
  switchCategory: [category: ClipboardCategory]
  clearAll: []
}>();
</script>

<template>
  <div class="category-bar">
    <div class="category-tabs">
      <button
        v-for="cat in categories"
        :key="cat.key"
        class="category-tab"
        :class="[{ active: activeCategory === cat.key }]"
        @click="emit('switchCategory', cat.key)"
      >
        <component :is="cat.icon" :size="13" />
        <span>{{ cat.label }}</span>
      </button>
    </div>
    <button
      type="button"
      class="clear-btn"
      :disabled="entryCount === 0"
      :title="$t('clipboard.clearHistoryKeepPinned')"
      @click="emit('clearAll')"
    >
      {{ $t('clipboard.clear') }}
    </button>
  </div>
</template>

<style scoped>
.category-bar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  flex-shrink: 0;
}
.category-tabs {
  display: flex;
  gap: var(--space-2);
  flex: 1;
  overflow-x: auto;
}
.category-tab {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-4);
  border: none;
  border-radius: var(--radius-pill);
  background: var(--color-fill-hover);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);
}
.category-tab:hover {
  color: var(--color-text-primary);
}
.category-tab.active {
  background: var(--color-accent-soft);
  color: var(--color-accent);
  font-weight: var(--weight-medium);
}
.clear-btn {
  flex-shrink: 0;
  padding: var(--space-1) var(--space-4);
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-error);
  font-size: var(--text-sm);
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard);
}
.clear-btn:hover:not(:disabled) {
  background: var(--color-fill-hover);
}
.clear-btn:disabled {
  opacity: var(--opacity-disabled);
  cursor: not-allowed;
}
</style>
