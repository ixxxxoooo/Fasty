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
