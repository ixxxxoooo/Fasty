<!-- @author ixxxxoooo -->
<!-- 便签历史抽屉 -->
<script setup lang="ts">
import type { StickyNoteColorTheme, StickyNoteItem } from '../constants';
import { ExternalLink, Plus, Search, Trash2, X } from 'lucide-vue-next';

defineProps<{
  visible: boolean
  noteList: StickyNoteItem[]
  currentNoteId: string
  searchQuery: string
  getColorTheme: (colorId: string) => StickyNoteColorTheme
  formatRelativeTime: (ts: number) => string
  getNoteSummary: (content: string) => string
}>();

const emit = defineEmits<{
  'close': []
  'update:searchQuery': [value: string]
  'switchToNote': [noteId: string]
  'openInNewWindow': [noteId: string]
  'deleteNote': [noteId: string]
  'createNew': []
}>();
</script>

<template>
  <transition name="drawer">
    <aside v-if="visible" class="history-drawer" @click.stop>
      <div class="history-header" data-tauri-drag-region>
        <div class="history-title-row">
          <span class="history-title">{{ $t('stickyNotes.historyTitle') }}</span>
          <span class="history-badge">{{ noteList.length }}</span>
          <div class="flex-1" data-tauri-drag-region />
          <button class="drawer-close-btn" :title="$t('common.close')" @click="emit('close')">
            <X :size="13" />
          </button>
        </div>
        <div class="history-search-row">
          <Search :size="12" class="search-icon" />
          <input
            :value="searchQuery"
            type="text"
            class="history-search-input"
            :placeholder="$t('stickyNotes.searchNotes')"
            @input="emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
          >
          <button v-if="searchQuery" class="clear-search-btn" @click="emit('update:searchQuery', '')">
            <X :size="10" />
          </button>
        </div>
      </div>

      <div class="history-list">
        <div v-if="noteList.length === 0" class="history-empty">
          {{ $t('stickyNotes.emptyNotes') }}
        </div>
        <div
          v-for="item in noteList"
          :key="item.id"
          class="history-item"
          :class="{ active: item.id === currentNoteId }"
          @click="emit('switchToNote', item.id)"
        >
          <div
            class="item-color-bar"
            :style="{
              backgroundColor:
                item.colorId === 'custom' && item.customColor ? item.customColor : getColorTheme(item.colorId).bgLight,
            }"
          />
          <div class="item-content-wrap">
            <div class="item-summary-line">
              <span class="item-summary">{{ getNoteSummary(item.content) }}</span>
              <span v-if="item.id === currentNoteId" class="item-current-tag">
                {{ $t('stickyNotes.currentBadge') }}
              </span>
            </div>
            <div class="item-meta-line">
              <span class="item-time">{{ formatRelativeTime(item.updatedAt || item.createdAt) }}</span>
              <span class="item-chars">{{ $t('stickyNotes.charCount', { count: (item.content || '').length }) }}</span>
            </div>
          </div>
          <div class="item-actions" @click.stop>
            <button
              class="item-action-btn"
              :title="$t('stickyNotes.openInNewWindow')"
              @click.stop="emit('openInNewWindow', item.id)"
            >
              <ExternalLink :size="11" />
            </button>
            <button
              class="item-action-btn danger"
              :title="$t('stickyNotes.deleteNote')"
              @click.stop="emit('deleteNote', item.id)"
            >
              <Trash2 :size="11" />
            </button>
          </div>
        </div>
      </div>

      <div class="history-footer">
        <button class="footer-new-btn" @click="emit('createNew')">
          <Plus :size="12" />
          <span>{{ $t('stickyNotes.newNote') }}</span>
        </button>
      </div>
    </aside>
  </transition>
</template>

<style scoped>
@import './StickyNotesHistoryDrawer.css';
</style>
