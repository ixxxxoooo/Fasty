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
    <div class="pl-toolbar">
      <div class="pl-seg" role="tablist">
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
      <span class="pl-grow" />
      <template v-if="mode === 'compare' && hasContent">
        <span v-if="identical" class="pl-chip ok">{{ $t('textDiff.identical') }}</span>
        <template v-else>
          <span class="pl-chip ok">+{{ stats.added }} {{ $t('textDiff.statAdded') }}</span>
          <span class="pl-chip bad">−{{ stats.removed }} {{ $t('textDiff.statRemoved') }}</span>
          <span class="pl-chip">{{ stats.same }} {{ $t('textDiff.statSame') }}</span>
        </template>
      </template>
      <button type="button" class="pl-btn ghost" @click="swapTexts">
        <ArrowLeftRight :size="14" />
        {{ $t('textDiff.swap') }}
      </button>
      <button
        type="button"
        class="pl-ibtn"
        :class="{ ok: copied }"
        :disabled="!hasContent"
        :title="$t('textDiff.copyDiff')"
        @click="copyDiffResult"
      >
        <Check v-if="copied" :size="14" />
        <Copy v-else :size="14" />
      </button>
      <button type="button" class="pl-ibtn" :disabled="!hasContent" :title="$t('common.clear')" @click="handleClear">
        <Trash2 :size="14" />
      </button>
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
