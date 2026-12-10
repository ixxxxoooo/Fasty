<!-- @author ixxxxoooo -->
<!-- 剪贴板历史 — 条目列表（含加载与空状态） -->
<script setup lang="ts">
import type { ClipboardCategory, ClipboardEntry } from '@/types';
import ClipboardEntryItem from './ClipboardEntryItem.vue';

defineProps<{
  isLoading: boolean
  displayEntries: ClipboardEntry[]
  activeCategory: ClipboardCategory
  searchQuery: string
  selectedIndex: number
  setItemRef: (id: number, el: HTMLElement | null) => void
}>();

const emit = defineEmits<{
  entryClick: [entry: ClipboardEntry, index: number]
  entryDblclick: [entry: ClipboardEntry, index: number]
}>();
</script>

<template>
  <div v-if="isLoading && displayEntries.length === 0" class="empty-state">
    {{ $t('common.loading') }}
  </div>

  <div v-else-if="displayEntries.length === 0" class="empty-state">
    <div class="empty-content">
      <p v-if="activeCategory === 'favorites' && !searchQuery">
        {{ $t('clipboard.noFavorites') }}
      </p>
      <p v-else>
        {{ searchQuery ? $t('clipboard.noMatch') : $t('clipboard.noHistory') }}
      </p>
      <p v-if="!searchQuery" class="empty-hint">
        {{ $t('clipboard.emptyHint') }}
      </p>
    </div>
  </div>

  <ul v-else class="entry-list pl-list">
    <ClipboardEntryItem
      v-for="(entry, index) in displayEntries"
      :key="entry.id"
      :entry="entry"
      :index="index"
      :selected="index === selectedIndex"
      :item-ref="(el) => setItemRef(entry.id, el)"
      :query="searchQuery"
      @click="(e, i) => emit('entryClick', e, i)"
      @dblclick="(e, i) => emit('entryDblclick', e, i)"
    />
  </ul>
</template>

<style scoped>
.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-tertiary);
  font-size: var(--text-md);
}
.empty-content {
  text-align: center;
}
.empty-hint {
  margin-top: 8px;
  font-size: var(--text-sm);
}

.entry-list {
  list-style: none;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
</style>
