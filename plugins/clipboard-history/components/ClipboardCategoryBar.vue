<!-- @author ixxxxoooo -->
<!-- 剪贴板历史 — 分类标签栏与清除按钮 -->
<script setup lang="ts">
import type { Component } from 'vue';
import type { ClipboardCategory } from '@/types';
import { Eraser } from 'lucide-vue-next';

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
      class="clear-btn"
      :disabled="entryCount === 0"
      :title="$t('clipboard.clearHistoryKeepPinned')"
      @click="emit('clearAll')"
    >
      <Eraser :size="13" />
    </button>
  </div>
</template>

<style scoped>
.category-bar {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 10px;
  border-bottom: 0.5px solid var(--color-separator);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
}
.category-tabs {
  display: flex;
  gap: 2px;
  flex: 1;
  overflow-x: auto;
}
.category-tab {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
  border-radius: var(--radius-sm);
  cursor: pointer;
  white-space: nowrap;
  transition: all var(--duration-fast);
}
.category-tab:hover {
  color: var(--color-text-primary);
  background: var(--color-bg-tertiary);
}
.category-tab.active {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  font-weight: 600;
}
.clear-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  flex-shrink: 0;
  transition: all var(--duration-fast);
}
.clear-btn:hover:not(:disabled) {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.clear-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}
</style>
