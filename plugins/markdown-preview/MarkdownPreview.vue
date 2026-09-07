<!-- @author ixxxxoooo -->
<!-- Markdown 预览 — 实时编辑与预览，支持 GFM 语法 -->
<script setup lang="ts">
import { Check, Copy, Edit3, Eye } from 'lucide-vue-next';
import { computed, inject, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { renderMarkdown } from '@/composables/useMarkdown';
import { fasty } from '@/services/fasty-api';

const { t } = useI18n();
const pluginData = inject<Record<string, string>>('pluginData', {});

const input = ref('');

const viewMode = ref<'split' | 'edit' | 'preview'>('split');
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;

// 使用统一 Markdown 渲染（含 DOMPurify 净化，防止 XSS）
const rendered = computed(() => renderMarkdown(input.value));

watch(input, (v) => {
  pluginData.content = v;
});

function copyText(text: string, field: string) {
  fasty.clipboard.write(text);
  copiedField.value = field;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

function copyHtml() {
  copyText(rendered.value, 'html');
}

onMounted(() => {
  if (pluginData.content) {
    input.value = pluginData.content;
  }
  else {
    input.value = t('markdown.defaultContent');
  }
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
      <button class="tool-btn" :title="$t('markdown.copyMarkdown')" @click="copyText(input, 'md')">
        <Check v-if="copiedField === 'md'" :size="13" class="copied" />
        <Copy v-else :size="13" />
      </button>
      <button class="tool-btn" :title="$t('markdown.copyHtml')" @click="copyHtml">
        HTML
      </button>
    </div>

    <div class="panels" :class="viewMode">
      <div v-if="viewMode !== 'preview'" class="edit-panel">
        <textarea v-model="input" class="edit-textarea" :placeholder="$t('markdown.inputPlaceholder')" />
      </div>
      <div v-if="viewMode !== 'edit'" class="preview-panel">
        <div class="markdown-body" v-html="rendered" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.md-preview {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.view-modes {
  display: flex;
  gap: 2px;
}
.mode-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: 1px solid var(--color-border-light);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 11px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.mode-btn.active {
  background: var(--color-accent);
  color: #fff;
  border-color: var(--color-accent);
}
.toolbar-spacer {
  flex: 1;
}
.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-size: 11px;
  padding: 0 6px;
}
.tool-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.panels {
  flex: 1;
  display: flex;
  overflow: hidden;
}
.panels.split .edit-panel,
.panels.split .preview-panel {
  flex: 1;
}
.panels.edit .edit-panel {
  flex: 1;
}
.panels.preview .preview-panel {
  flex: 1;
}
.edit-panel {
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--color-border-light);
}
.panels.edit .edit-panel {
  border-right: none;
}
.edit-textarea {
  flex: 1;
  border: none;
  padding: 12px;
  font-size: 13px;
  font-family: var(--font-mono);
  line-height: 1.7;
  color: var(--color-text-primary);
  background: var(--color-bg-primary);
  resize: none;
  outline: none;
}
.preview-panel {
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  background: var(--color-bg-primary);
}
.markdown-body {
  padding: 16px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--color-text-primary);
}
.copied {
  color: var(--color-success);
}

/* Markdown 样式 */
.markdown-body :deep(h1) {
  font-size: 1.5em;
  font-weight: 700;
  margin: 16px 0 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--color-border-light);
}
.markdown-body :deep(h2) {
  font-size: 1.25em;
  font-weight: 600;
  margin: 14px 0 6px;
}
.markdown-body :deep(h3) {
  font-size: 1.1em;
  font-weight: 600;
  margin: 12px 0 4px;
}
.markdown-body :deep(p) {
  margin: 6px 0;
}
.markdown-body :deep(ul),
.markdown-body :deep(ol) {
  padding-left: 24px;
  margin: 6px 0;
}
.markdown-body :deep(li) {
  margin: 3px 0;
}
.markdown-body :deep(blockquote) {
  border-left: 3px solid var(--color-accent);
  padding: 4px 12px;
  margin: 8px 0;
  color: var(--color-text-secondary);
  background: var(--color-bg-secondary);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}
.markdown-body :deep(code) {
  font-family: var(--font-mono);
  font-size: 0.9em;
  padding: 1px 4px;
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
}
.markdown-body :deep(pre) {
  padding: 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-tertiary);
  overflow-x: auto;
  margin: 8px 0;
}
.markdown-body :deep(pre code) {
  background: transparent;
  padding: 0;
}
.markdown-body :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 8px 0;
}
.markdown-body :deep(th),
.markdown-body :deep(td) {
  border: 1px solid var(--color-border);
  padding: 6px 10px;
  font-size: 13px;
}
.markdown-body :deep(th) {
  background: var(--color-bg-secondary);
  font-weight: 600;
}
.markdown-body :deep(hr) {
  border: none;
  border-top: 1px solid var(--color-border-light);
  margin: 12px 0;
}
.markdown-body :deep(a) {
  color: var(--color-accent);
  text-decoration: none;
}
.markdown-body :deep(a:hover) {
  text-decoration: underline;
}
.markdown-body :deep(img) {
  max-width: 100%;
  border-radius: var(--radius-md);
}
.markdown-body :deep(strong) {
  font-weight: 600;
}
.markdown-body :deep(del) {
  color: var(--color-text-tertiary);
}
.markdown-body :deep(input[type='checkbox']) {
  margin-right: 6px;
}
</style>
