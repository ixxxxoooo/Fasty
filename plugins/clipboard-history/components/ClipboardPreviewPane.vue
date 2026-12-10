<!-- @author ixxxxoooo -->
<!-- 剪贴板历史 — 右侧预览与操作面板（对应原型 .clip-prev） -->
<script setup lang="ts">
import type { ClipboardEntry } from '@/types';
import { Check, Copy, File, Pin, Star, StarOff, Trash2 } from 'lucide-vue-next';
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { CODE_LANGUAGE_LABEL, detectCodeLanguage, parseQueryTerms } from '../clipboardHighlight';
import { getFileName, imagePreviewSrc, isFilePath, isImageContent } from '../clipboardHistoryUtils';
import ClipboardHighlightText from './ClipboardHighlightText';

const props = defineProps<{
  entry: ClipboardEntry | null
  copied: boolean
  /** 当前搜索词：有搜索词时预览以关键字高亮为主 */
  query: string
}>();

const emit = defineEmits<{
  copy: [entry: ClipboardEntry]
  toggleFavorite: [id: number]
  pinToDesktop: [entry: ClipboardEntry]
  delete: [id: number]
}>();

/** 代码预览按需加载 CodeMirror，避免拖慢首屏（宿主公共组件） */
const CodeEditor = defineAsyncComponent(() => import('@/components/editor/CodeEditor.vue'));

const bodyRef = ref<HTMLElement | null>(null);
const isDark = ref(document.documentElement.classList.contains('dark'));

const isImage = computed(() => (props.entry ? isImageContent(props.entry) : false));
const isFile = computed(() => (props.entry ? isFilePath(props.entry) : false));
const isText = computed(() => !!props.entry && !isImage.value && !isFile.value);
const textLength = computed(() => (isText.value && props.entry ? props.entry.content.length : 0));

/** 识别出的代码语言（仅文本条目） */
const codeLang = computed(() => (isText.value && props.entry ? detectCodeLanguage(props.entry.content) : null));
const hasQuery = computed(() => parseQueryTerms(props.query).length > 0);
/** 无搜索词且识别为代码时走语法高亮；搜索时展示关键字高亮的原文 */
const showCode = computed(() => !!codeLang.value && !hasQuery.value);

/** 搜索时把第一处命中滚动到预览中部 */
watch(
  () => [props.entry?.id, props.query] as const,
  async () => {
    if (!hasQuery.value)
      return;
    await nextTick();
    bodyRef.value?.querySelector('mark')?.scrollIntoView({ block: 'center', behavior: 'auto' });
  },
);

/** 跟随系统深浅色切换，保证代码配色正确 */
let themeObserver: MutationObserver | null = null;
onMounted(() => {
  themeObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark');
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
});
onUnmounted(() => {
  themeObserver?.disconnect();
  themeObserver = null;
});
</script>

<template>
  <section class="clip-prev">
    <template v-if="entry">
      <div ref="bodyRef" class="clip-prev-body">
        <img v-if="isImage" :src="imagePreviewSrc(entry)" :alt="$t('clipboard.imagePreview')" class="clip-prev-img">
        <div v-else-if="isFile" class="clip-prev-file" data-selectable>
          <File :size="28" />
          <b>{{ getFileName(entry.content.trim()) }}</b>
          <span>{{ entry.content.trim() }}</span>
        </div>
        <CodeEditor
          v-else-if="showCode && codeLang"
          class="clip-prev-code"
          :model-value="entry.content"
          :language="codeLang"
          :dark="isDark"
          :show-line-numbers="false"
          readonly
        />
        <pre
          v-else
          class="clip-prev-text"
          :class="{ mono: !!codeLang }"
          data-selectable
        ><ClipboardHighlightText :text="entry.content" :query="query" /></pre>
      </div>
      <div class="clip-prev-foot">
        <button type="button" class="pl-btn primary" @click="emit('copy', entry)">
          <Check v-if="copied" :size="14" />
          <Copy v-else :size="14" />
          {{ $t('common.copy') }}
        </button>
        <button type="button" class="pl-btn" @click="emit('toggleFavorite', entry.id)">
          <StarOff v-if="entry.is_favorited" :size="14" />
          <Star v-else :size="14" />
          {{ entry.is_favorited ? $t('common.unfavorite') : $t('common.favorite') }}
        </button>
        <button type="button" class="pl-btn" @click="emit('pinToDesktop', entry)">
          <Pin :size="14" />
          {{ $t('clipboard.pinToDesktop') }}
        </button>
        <span class="pl-grow" />
        <span v-if="codeLang" class="clip-prev-lang">{{ CODE_LANGUAGE_LABEL[codeLang] }}</span>
        <span v-if="textLength" class="clip-prev-count">{{ $t('clipboard.characters', { n: textLength }) }}</span>
        <button type="button" class="pl-btn danger ghost" @click="emit('delete', entry.id)">
          <Trash2 :size="14" />
          {{ $t('common.delete') }}
        </button>
      </div>
    </template>
    <div v-else class="clip-prev-empty">
      {{ $t('clipboard.selectEntry') }}
    </div>
  </section>
</template>

<style scoped>
.clip-prev {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: var(--color-fill-hover);
}
.clip-prev-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: auto;
}
.clip-prev-text {
  flex: 1;
  margin: 0;
  padding: var(--space-6) var(--space-8);
  font-family: inherit;
  font-size: var(--text-base);
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  user-select: text;
}
.clip-prev-code {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.clip-prev-text.mono {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
}
.clip-prev-lang {
  padding: 0 var(--space-3);
  border-radius: var(--radius-sm);
  background: var(--color-accent-soft);
  color: var(--color-accent);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  line-height: 18px;
}
.clip-prev-img {
  max-width: 100%;
  max-height: 100%;
  margin: auto;
  padding: var(--space-5);
  object-fit: contain;
}
.clip-prev-file {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  padding: var(--space-8);
  color: var(--color-text-secondary);
  text-align: center;
  user-select: text;
}
.clip-prev-file b {
  color: var(--color-text-primary);
  font-size: var(--text-md);
}
.clip-prev-file span {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  word-break: break-all;
}
.clip-prev-foot {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  border-top: 0.5px solid var(--color-separator);
}
.clip-prev-count {
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
}
.clip-prev-empty {
  display: grid;
  flex: 1;
  place-items: center;
  color: var(--color-text-tertiary);
  font-size: var(--text-base);
}
</style>
