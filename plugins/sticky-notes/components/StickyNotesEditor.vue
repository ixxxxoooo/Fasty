<!-- @author ixxxxoooo -->
<!-- 便签 TipTap 编辑器区域 -->
<script setup lang="ts">
import type { Editor } from '@tiptap/vue-3';
import { EditorContent } from '@tiptap/vue-3';

defineProps<{
  editor: Editor | undefined;
}>();

const emit = defineEmits<{
  dismissPopovers: [];
}>();
</script>

<template>
  <main class="sticky-body" @click="emit('dismissPopovers')">
    <EditorContent v-if="editor" :editor="editor" class="tiptap-wrapper" />
  </main>
</template>

<style scoped>
.sticky-body {
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  padding: 30px 14px 14px 14px;
  overflow-y: auto;
  user-select: text;
}

.tiptap-wrapper {
  min-height: 100%;
}

.tiptap-wrapper :deep(.tiptap) {
  outline: none;
  min-height: 100%;
  line-height: 1.6;
  font-family: inherit;
  font-size: inherit;
  color: inherit;
}

.tiptap-wrapper :deep(.tiptap p.is-editor-empty:first-child::before) {
  content: attr(data-placeholder);
  float: left;
  color: inherit;
  opacity: 0.38;
  pointer-events: none;
  height: 0;
}

.tiptap-wrapper :deep(h1) {
  font-size: 1.35em;
  font-weight: 700;
  margin: 0.35em 0 0.25em;
  line-height: 1.3;
}

.tiptap-wrapper :deep(h2) {
  font-size: 1.2em;
  font-weight: 600;
  margin: 0.3em 0 0.2em;
  line-height: 1.3;
}

.tiptap-wrapper :deep(h3) {
  font-size: 1.08em;
  font-weight: 600;
  margin: 0.25em 0 0.15em;
}

.tiptap-wrapper :deep(p) {
  margin: 0.25em 0;
}

.tiptap-wrapper :deep(ul),
.tiptap-wrapper :deep(ol) {
  margin: 0.2em 0 0.2em 1.2em;
  padding: 0;
}

.tiptap-wrapper :deep(li) {
  margin: 0.15em 0;
}

.tiptap-wrapper :deep(blockquote) {
  margin: 0.35em 0;
  padding: 0 0.6em;
  border-left: 3px solid currentColor;
  opacity: 0.85;
}

.tiptap-wrapper :deep(code) {
  font-family: ui-monospace, Menlo, Monaco, Consolas, monospace;
  font-size: 0.88em;
  padding: 1px 4px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.08);
}

:global(.dark) .tiptap-wrapper :deep(code) {
  background: rgba(255, 255, 255, 0.12);
}

.tiptap-wrapper :deep(pre) {
  padding: 6px 8px;
  border-radius: 5px;
  background: rgba(0, 0, 0, 0.06);
  overflow-x: auto;
  margin: 0.35em 0;
}

:global(.dark) .tiptap-wrapper :deep(pre) {
  background: rgba(255, 255, 255, 0.08);
}

.tiptap-wrapper :deep(hr) {
  border: none;
  border-top: 1px solid rgba(0, 0, 0, 0.1);
  margin: 0.8em 0;
}

:global(.dark) .tiptap-wrapper :deep(hr) {
  border-top: 1px solid rgba(255, 255, 255, 0.12);
}
</style>
