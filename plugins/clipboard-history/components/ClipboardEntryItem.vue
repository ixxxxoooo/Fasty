<!-- @author ixxxxoooo -->
<!-- 剪贴板历史 — 单条条目（对应原型 .pl-item.clip：图标块 + 标题 + 来源/时间） -->
<script setup lang="ts">
import type { ClipboardEntry } from '@/types';
import { File, Pin, Star, Type } from 'lucide-vue-next';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  formatClipboardTime,
  getFileName,
  imagePreviewSrc,
  isFilePath,
  isImageContent,
} from '../clipboardHistoryUtils';
import ClipboardHighlightText from './ClipboardHighlightText';

const props = defineProps<{
  entry: ClipboardEntry
  index: number
  selected: boolean
  /** 当前搜索词，用于标题高亮 */
  query?: string
  itemRef?: (el: HTMLElement | null) => void
}>();

const emit = defineEmits<{
  click: [entry: ClipboardEntry, index: number]
  dblclick: [entry: ClipboardEntry, index: number]
}>();

const { t, locale } = useI18n();
const currentLocale = computed(() => (typeof locale === 'string' ? locale : locale.value));

const isImage = computed(() => isImageContent(props.entry));
const isFile = computed(() => isFilePath(props.entry));
const thumbSrc = computed(() => (isImage.value ? imagePreviewSrc(props.entry) : ''));

/** 单行标题：图片显示类型名、文件显示文件名、文本折叠空白 */
const title = computed(() => {
  if (isImage.value)
    return t('clipboard.imagePreview');
  if (isFile.value)
    return getFileName(props.entry.content.trim());
  return props.entry.content.replace(/\s+/g, ' ').trim();
});

/** 副标题：来源应用 · 相对时间 */
const subtitle = computed(() => {
  const time = formatClipboardTime(props.entry.created_at, t, currentLocale.value);
  return props.entry.source_app ? `${props.entry.source_app} · ${time}` : time;
});
</script>

<template>
  <li
    :ref="(el) => itemRef?.(el as HTMLElement | null)"
    class="clip-item"
    :class="{ on: selected }"
    @click="emit('click', entry, index)"
    @dblclick="emit('dblclick', entry, index)"
    @mousedown.prevent
  >
    <span class="clip-ic">
      <img v-if="isImage" :src="thumbSrc" alt="" class="clip-thumb">
      <File v-else-if="isFile" :size="14" />
      <Type v-else :size="14" />
    </span>
    <div class="clip-meta">
      <span class="clip-title"><ClipboardHighlightText :text="title" :query="query ?? ''" /></span>
      <span class="clip-sub">{{ subtitle }}</span>
    </div>
    <Star v-if="entry.is_favorited" :size="12" class="clip-flag fav" />
    <Pin v-if="entry.is_pinned" :size="12" class="clip-flag pin" />
  </li>
</template>

<style scoped>
@import './ClipboardEntryItem.css';
</style>
