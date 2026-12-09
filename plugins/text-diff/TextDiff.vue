<!-- @author ixxxxoooo -->
<!-- 文本对比工具 — 左右分栏 CodeMirror 编辑器 + 差异高亮 -->
<script setup lang="ts">
import { ArrowLeftRight, Check, Copy, Trash2 } from 'lucide-vue-next';
import AppSelect from '@/components/common/AppSelect.vue';
import { useTextDiff } from './composables/useTextDiff';

const {
  leftText,
  rightText,
  language,
  copied,
  leftRef,
  rightRef,
  languages,
  diffStats,
  swapTexts,
  copyDiffResult,
  handleClear,
} = useTextDiff();
</script>

<template>
  <div class="text-diff">
    <!-- 工具栏 -->
    <div class="toolbar">
      <div class="toolbar-left">
        <AppSelect v-model="language" :options="languages" size="sm" />
        <button class="tool-btn" :title="$t('textDiff.swap')" @click="swapTexts">
          <ArrowLeftRight :size="14" />
        </button>
        <button
          class="tool-btn"
          :disabled="!leftText && !rightText"
          :title="$t('textDiff.copyDiff')"
          @click="copyDiffResult"
        >
          <Check v-if="copied" :size="14" class="copied-icon" />
          <Copy v-else :size="14" />
        </button>
        <button class="tool-btn" :title="$t('common.clear')" @click="handleClear">
          <Trash2 :size="14" />
        </button>
      </div>
      <div class="toolbar-right">
        <span v-if="diffStats.same && (leftText || rightText)" class="diff-badge same">
          {{ $t('textDiff.identical') }}
        </span>
        <template v-else-if="diffStats.removed > 0 || diffStats.added > 0">
          <span class="diff-badge removed">-{{ diffStats.removed }}</span>
          <span class="diff-badge added">+{{ diffStats.added }}</span>
        </template>
      </div>
    </div>

    <!-- 编辑器区域 -->
    <div class="editors-container">
      <div class="editor-panel">
        <div class="panel-label">
          {{ $t('textDiff.original') }}
        </div>
        <div ref="leftRef" class="editor-wrapper" />
      </div>
      <div class="editor-divider" />
      <div class="editor-panel">
        <div class="panel-label">
          {{ $t('textDiff.modifiedText') }}
        </div>
        <div ref="rightRef" class="editor-wrapper" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.text-diff {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-bottom: 0.5px solid var(--color-separator);
  flex-shrink: 0;
  gap: 8px;
}

.toolbar-left {
  display: flex;
  gap: 4px;
  align-items: center;
}

.toolbar-right {
  display: flex;
  gap: 4px;
  align-items: center;
}

.lang-select {
  padding: 4px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
}

/* 纯图标幽灵按钮，对齐剪贴板 action-btn */
.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all var(--duration-fast);
  flex-shrink: 0;
}

.tool-btn:hover:not(:disabled) {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.tool-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.copied-icon {
  color: var(--color-success);
}

.diff-badge {
  font-size: var(--text-xs);
  font-weight: 600;
  font-family: var(--font-mono);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
}

.diff-badge.same {
  background: color-mix(in srgb, var(--color-success) 12%, transparent);
  color: var(--color-success);
}

.diff-badge.added {
  background: color-mix(in srgb, var(--color-success) 12%, transparent);
  color: var(--color-success);
}

.diff-badge.removed {
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
  color: var(--color-error);
}

.editors-container {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.editor-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.panel-label {
  padding: 4px 12px;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-tertiary);
  background: var(--color-bg-secondary);
  border-bottom: 0.5px solid var(--color-separator);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.editor-wrapper {
  flex: 1;
  overflow: hidden;
}

.editor-wrapper :deep(.cm-editor) {
  height: 100%;
}

.editor-divider {
  width: 1px;
  background: var(--color-border);
  flex-shrink: 0;
}

/* 差异行高亮 */
:deep(.diff-line-added) {
  background-color: rgba(52, 199, 89, 0.15) !important;
}

:deep(.diff-line-removed) {
  background-color: rgba(255, 59, 48, 0.15) !important;
}
</style>
