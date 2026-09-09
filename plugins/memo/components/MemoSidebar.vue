<!-- @author ixxxxoooo -->
<!-- 备忘录左侧列表：搜索、新增与笔记条目 -->
<script setup lang="ts">
import type { MemoNote } from '../types';
import { PanelLeftClose, Plus, Search } from 'lucide-vue-next';
import { formatTime, getNoteDisplayTitle, plainPreview } from '../memoUtils';

defineProps<{
  collapsed: boolean
  searchQuery: string
  filteredNotes: MemoNote[]
  activeId: string | null
  locale: string
}>();

const emit = defineEmits<{
  'update:searchQuery': [value: string]
  'addNote': []
  'toggleSidebar': []
  'selectNote': [id: string]
}>();
</script>

<template>
  <aside class="sidebar" :class="[{ collapsed }]">
    <div class="sidebar-inner">
      <div class="sidebar-head">
        <div class="search-wrap">
          <Search :size="13" class="search-icon" />
          <input
            :value="searchQuery"
            class="search-input"
            :placeholder="$t('memo.searchPlaceholder')"
            @input="emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
          >
        </div>
        <button class="ghost-btn" :title="$t('memo.addNew')" @click="emit('addNote')">
          <Plus :size="14" />
        </button>
        <button class="ghost-btn" :title="$t('memo.collapseSidebar')" @click="emit('toggleSidebar')">
          <PanelLeftClose :size="14" />
        </button>
      </div>

      <div class="note-list">
        <button
          v-for="note in filteredNotes"
          :key="note.id"
          class="note-item"
          :class="[{ active: note.id === activeId }]"
          @click="emit('selectNote', note.id)"
        >
          <div class="note-item-top">
            <span class="note-title">{{ getNoteDisplayTitle(note, $t('memo.untitled')) }}</span>
          </div>
          <span class="note-preview">{{ plainPreview(note.content, $t('memo.noContent')) }}</span>
          <span class="note-time">{{ formatTime(note.updatedAt, locale) }}</span>
        </button>
        <div v-if="!filteredNotes.length" class="empty-list">
          {{ searchQuery ? $t('memo.noMatch') : $t('memo.emptyHint') }}
        </div>
      </div>
    </div>
  </aside>
</template>
