<!-- @author ixxxxoooo -->
<!-- 剪贴板历史 — 单条条目 -->
<script setup lang="ts">
import type { ClipboardEntry } from '@/types';
import { AppWindow, Check, Copy, File, Pin, Star, StarOff, Trash2 } from 'lucide-vue-next';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  contentTypeLabel,
  formatClipboardTime,
  getFileName,
  imagePreviewSrc,
  isFilePath,
  isImageContent,
  truncate,
} from '../clipboardHistoryUtils';

defineProps<{
  entry: ClipboardEntry
  index: number
  selected: boolean
  copiedId: number | null
  itemRef?: (el: HTMLElement | null) => void
}>();

const emit = defineEmits<{
  click: [entry: ClipboardEntry, index: number]
  dblclick: [entry: ClipboardEntry, index: number]
  toggleFavorite: [id: number]
  pinToDesktop: [entry: ClipboardEntry]
  copy: [entry: ClipboardEntry]
  delete: [id: number]
}>();

const { t, locale } = useI18n();
const currentLocale = computed(() => (typeof locale === 'string' ? locale : locale.value));
</script>

<template>
  <li
    :ref="(el) => itemRef?.(el as HTMLElement | null)"
    class="entry-item"
    :class="[
      {
        pinned: entry.is_pinned,
        favorited: entry.is_favorited,
        selected,
      },
    ]"
    @click="emit('click', entry, index)"
    @dblclick="emit('dblclick', entry, index)"
    @mousedown.prevent
  >
    <div class="entry-content">
      <div v-if="isImageContent(entry)" class="entry-image-preview">
        <img :src="imagePreviewSrc(entry)" :alt="$t('clipboard.imagePreview')" class="preview-img">
      </div>

      <div v-else-if="isFilePath(entry)" class="entry-file">
        <File :size="14" class="file-icon" />
        <div class="file-info">
          <span class="file-name">{{ getFileName(entry.content.trim()) }}</span>
          <span class="file-path">{{ entry.content.trim() }}</span>
        </div>
      </div>

      <p v-else class="entry-text">
        {{ truncate(entry.content) }}
      </p>

      <div class="entry-meta">
        <span v-if="entry.is_favorited" class="entry-badge fav">
          <Star :size="10" /> {{ $t('clipboard.favorited') }}
        </span>
        <span
          v-if="entry.source_app"
          class="entry-source"
          :title="$t('clipboard.sourceApp', { app: entry.source_app })"
        >
          <AppWindow :size="10" class="source-icon" />
          <span class="source-name">{{ entry.source_app }}</span>
        </span>
        <span class="entry-time">{{ formatClipboardTime(entry.created_at, t, currentLocale) }}</span>
        <span v-if="entry.content_type !== 'text'" class="entry-type-badge">
          {{ contentTypeLabel(entry.content_type, t) }}
        </span>
      </div>
    </div>

    <div class="entry-actions">
      <button
        class="action-btn"
        :title="entry.is_favorited ? $t('common.unfavorite') : $t('common.favorite')"
        @click.stop="emit('toggleFavorite', entry.id)"
      >
        <StarOff v-if="entry.is_favorited" :size="14" class="fav-icon" />
        <Star v-else :size="14" />
      </button>
      <button class="action-btn" :title="$t('clipboard.pinToDesktop')" @click.stop="emit('pinToDesktop', entry)">
        <Pin :size="14" />
      </button>
      <button class="action-btn" :title="$t('common.copy')" @click.stop="emit('copy', entry)">
        <Check v-if="copiedId === entry.id" :size="14" class="copied-icon" />
        <Copy v-else :size="14" />
      </button>
      <button class="action-btn" :title="$t('common.delete')" @click.stop="emit('delete', entry.id)">
        <Trash2 :size="14" />
      </button>
    </div>
  </li>
</template>

<style scoped>
@import './ClipboardEntryItem.css';
</style>
