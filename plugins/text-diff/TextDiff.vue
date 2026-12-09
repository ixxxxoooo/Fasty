<!-- @author ixxxxoooo -->
<!-- 文本对比工具 — 「左右对比」并排对齐视图 + 「编辑文本」CodeMirror 双栏编辑 -->
<script setup lang="ts">
import { ArrowLeftRight, Check, Copy, Trash2 } from 'lucide-vue-next';
import AppSelect from '@/components/common/AppSelect.vue';
import PluginEmptyState from '@/components/common/PluginEmptyState.vue';
import { useTextDiff } from './composables/useTextDiff';
import TextDiffCompare from './TextDiffCompare.vue';

const {
  language,
  mode,
  copied,
  leftRef,
  rightRef,
  languages,
  rows,
  stats,
  hasContent,
  identical,
  setMode,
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
        <div class="seg" role="tablist">
          <button
            role="tab"
            :aria-selected="mode === 'compare'"
            :class="{ on: mode === 'compare' }"
            @click="setMode('compare')"
          >
            {{ $t('textDiff.modeCompare') }}
          </button>
          <button role="tab" :aria-selected="mode === 'edit'" :class="{ on: mode === 'edit' }" @click="setMode('edit')">
            {{ $t('textDiff.modeEdit') }}
          </button>
        </div>
        <AppSelect v-if="mode === 'edit'" v-model="language" :options="languages" size="sm" />
      </div>
      <div class="toolbar-right">
        <template v-if="mode === 'compare' && hasContent">
          <span v-if="identical" class="chip same">{{ $t('textDiff.identical') }}</span>
          <template v-else>
            <span class="chip added">+{{ stats.added }} {{ $t('textDiff.statAdded') }}</span>
            <span class="chip removed">−{{ stats.removed }} {{ $t('textDiff.statRemoved') }}</span>
            <span class="chip">{{ stats.same }} {{ $t('textDiff.statSame') }}</span>
          </template>
        </template>
        <button class="tool-btn" :title="$t('textDiff.swap')" @click="swapTexts">
          <ArrowLeftRight :size="14" />
        </button>
        <button class="tool-btn" :disabled="!hasContent" :title="$t('textDiff.copyDiff')" @click="copyDiffResult">
          <Check v-if="copied" :size="14" class="copied-icon" />
          <Copy v-else :size="14" />
        </button>
        <button class="tool-btn" :disabled="!hasContent" :title="$t('common.clear')" @click="handleClear">
          <Trash2 :size="14" />
        </button>
      </div>
    </div>

    <!-- 编辑模式：左右 CodeMirror -->
    <div v-if="mode === 'edit'" class="editors-container">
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

    <!-- 对比模式：空内容时引导去编辑 -->
    <PluginEmptyState v-else-if="!hasContent" vertical>
      {{ $t('textDiff.emptyHint') }}
    </PluginEmptyState>
    <TextDiffCompare v-else :rows="rows" />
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
  padding: var(--space-3) var(--space-5);
  border-bottom: 0.5px solid var(--color-separator);
  flex-shrink: 0;
  gap: var(--space-4);
}

.toolbar-left,
.toolbar-right {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

/* 分段控件（macOS Segmented Control） */
.seg {
  display: inline-flex;
  padding: var(--space-1);
  gap: var(--space-1);
  border-radius: var(--radius-md);
  background: var(--color-fill-hover);
}

.seg button {
  padding: var(--space-2) var(--space-6);
  border: none;
  border-radius: calc(var(--radius-md) - 2px);
  background: transparent;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition:
    background-color var(--duration-normal) var(--ease-standard),
    color var(--duration-normal) var(--ease-standard),
    box-shadow var(--duration-normal) var(--ease-standard);
}

.seg button.on {
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-weight: var(--weight-medium);
  box-shadow: var(--shadow-sm);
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
  opacity: var(--opacity-disabled);
  cursor: not-allowed;
}

.copied-icon {
  color: var(--color-success);
}

.chip {
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  padding: var(--space-1) var(--space-4);
  border-radius: var(--radius-pill);
  background: var(--color-fill-hover);
  color: var(--color-text-secondary);
}

.chip.same,
.chip.added {
  background: color-mix(in srgb, var(--color-success) 12%, transparent);
  color: var(--color-success);
}

.chip.removed {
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
  padding: var(--space-2) var(--space-6);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  color: var(--color-text-tertiary);
  background: var(--color-bg-secondary);
  border-bottom: 0.5px solid var(--color-separator);
  letter-spacing: var(--tracking-wide);
}

.editor-wrapper {
  flex: 1;
  overflow: hidden;
}

/* 封装第三方库 CodeMirror：需穿透其内部节点撑满高度 */
.editor-wrapper :deep(.cm-editor) {
  height: 100%;
}

.editor-divider {
  width: 0.5px;
  background: var(--color-separator);
  flex-shrink: 0;
}
</style>
