<!-- @author ixxxxoooo -->
<!-- Markdown 预览 — 实时编辑与预览，支持 GFM 语法 -->
<script setup lang="ts">
import { Check, Copy, Edit3, Eye, Trash2 } from 'lucide-vue-next';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { renderMarkdown } from '@/composables/useMarkdown';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const route = useRoute();
const pluginData = inject<Record<string, string>>('pluginData', {});

const input = ref('');
const textareaRef = ref<HTMLTextAreaElement | null>(null);

const viewMode = ref<'split' | 'edit' | 'preview'>('split');
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;

// 使用统一 Markdown 渲染（含 DOMPurify 净化，防止 XSS）
const rendered = computed(() => renderMarkdown(input.value));

watch(input, (v) => {
  pluginData.content = v;
});

async function copyText(text: string, field: string) {
  try {
    await fasty.clipboard.write(text);
  }
  catch (e: unknown) {
    logger.debug('markdown-preview', 'fasty 复制失败，降级浏览器剪贴板', e);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
    }
  }
  copiedField.value = field;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

function copyHtml() {
  void copyText(rendered.value, 'html');
}

function handleClear() {
  input.value = '';
  pluginData.content = '';
  textareaRef.value?.focus();
}

onUnmounted(() => {
  if (copyTimer)
    clearTimeout(copyTimer);
});

function handleTab() {
  const textarea = textareaRef.value;
  if (!textarea)
    return;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const val = input.value;
  input.value = `${val.substring(0, start)}  ${val.substring(end)}`;
  nextTick(() => {
    textarea.selectionStart = textarea.selectionEnd = start + 2;
  });
}

function syncInputFromRouteOrPluginData() {
  const fromQuery
    = (typeof route?.query?.initialContent === 'string' ? route.query.initialContent : '')
      || (typeof route?.query?.text === 'string' ? route.query.text : '');

  if (fromQuery) {
    input.value = fromQuery;
  }
  else if (pluginData.content !== undefined && pluginData.content !== '') {
    input.value = pluginData.content;
  }
  else if (!input.value) {
    input.value = t('markdown.defaultContent');
  }
}

watch(
  () => [route?.query?.initialContent, route?.query?.text],
  () => {
    syncInputFromRouteOrPluginData();
  },
);

onMounted(() => {
  syncInputFromRouteOrPluginData();
});
</script>

<template>
  <div class="md-preview">
    <div class="toolbar">
      <div class="view-modes">
        <button class="mode-btn" :class="[{ active: viewMode === 'split' }]" @click="viewMode = 'split'">
          {{ $t('markdown.split') }}
        </button>
        <button class="mode-btn" :class="[{ active: viewMode === 'edit' }]" @click="viewMode = 'edit'">
          <Edit3 :size="12" /> {{ $t('markdown.editor') }}
        </button>
        <button class="mode-btn" :class="[{ active: viewMode === 'preview' }]" @click="viewMode = 'preview'">
          <Eye :size="12" /> {{ $t('markdown.preview') }}
        </button>
      </div>
      <div class="toolbar-spacer" />
      <button class="tool-btn" :title="$t('common.clear')" @click="handleClear">
        <Trash2 :size="13" />
      </button>
      <button class="tool-btn" :title="$t('markdown.copyMarkdown')" @click="copyText(input, 'md')">
        <Check v-if="copiedField === 'md'" :size="13" class="copied" />
        <Copy v-else :size="13" />
      </button>
      <button class="tool-btn" :title="$t('markdown.copyHtml')" @click="copyHtml">
        <Check v-if="copiedField === 'html'" :size="13" class="copied" />
        <span v-else>HTML</span>
      </button>
    </div>

    <div class="panels" :class="viewMode">
      <div v-if="viewMode !== 'preview'" class="edit-panel">
        <textarea
          ref="textareaRef"
          v-model="input"
          class="edit-textarea"
          :placeholder="$t('markdown.inputPlaceholder')"
          @keydown.tab.prevent="handleTab"
        />
      </div>
      <div v-if="viewMode !== 'edit'" class="preview-panel">
        <div class="markdown-body" v-html="rendered" />
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './MarkdownPreview.css';
</style>
