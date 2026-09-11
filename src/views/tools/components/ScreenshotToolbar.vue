<!-- @author ixxxxoooo -->
<!-- 截图编辑器 — 固定工具栏：绘图 | 标记 | 编辑操作 | 输出操作 -->
<script setup lang="ts">
import type { Tool } from '../types';
import {
  BringToFront,
  Check,
  Copy,
  Download,
  Eraser,
  Redo2,
  ScanText,
  SendToBack,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-vue-next';
import { computed } from 'vue';
import AppSelect from '@/components/common/AppSelect.vue';
import { SCREENSHOT_COLORS } from '../composables/useScreenshotShapes';

interface ToolItem {
  key: Tool
  icon: unknown
  label: string
}

const props = defineProps<{
  tools: ToolItem[]
  undoStackLength: number
  redoStackLength: number
  shapesLength: number
  hasSelection: boolean
  lineWidthOptions: { value: number, label: string }[]
  viewScale: number
  zoomPercent: number
  copiedField: string
  isSaving: boolean
  isOcrBusy: boolean
}>();

const emit = defineEmits<{
  undo: []
  redo: []
  clearAll: []
  delete: []
  bringForward: []
  sendBackward: []
  zoomOut: []
  zoomIn: []
  resetZoom: []
  copy: []
  save: []
  ocr: []
}>();

const currentTool = defineModel<Tool>('currentTool', { required: true });
const currentColor = defineModel<string>('currentColor', { required: true });
const currentLineWidth = defineModel<number>('currentLineWidth', { required: true });

/** 绘图工具组 */
const drawTools = computed(() =>
  props.tools.filter(t => ['select', 'rect', 'circle', 'arrow', 'line', 'pen'].includes(t.key)),
);
/** 标记工具组 */
const markTools = computed(() => props.tools.filter(t => ['text', 'highlight', 'mosaic', 'step'].includes(t.key)));
</script>

<template>
  <div class="toolbar">
    <!-- 绘图工具 -->
    <div class="tool-group">
      <button
        v-for="tool in drawTools"
        :key="tool.key"
        class="t-btn"
        :class="[{ active: currentTool === tool.key }]"
        :title="tool.label"
        @click="currentTool = tool.key"
      >
        <component :is="tool.icon" v-if="tool.icon" :size="13" />
        <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10" />
          <text x="12" y="16" text-anchor="middle" font-size="12" font-weight="bold" fill="currentColor" stroke="none">
            1
          </text>
        </svg>
      </button>
    </div>

    <div class="sep" />

    <!-- 标记工具 -->
    <div class="tool-group">
      <button
        v-for="tool in markTools"
        :key="tool.key"
        class="t-btn"
        :class="[{ active: currentTool === tool.key }]"
        :title="tool.label"
        @click="currentTool = tool.key"
      >
        <component :is="tool.icon" v-if="tool.icon" :size="13" />
        <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10" />
          <text x="12" y="16" text-anchor="middle" font-size="12" font-weight="bold" fill="currentColor" stroke="none">
            1
          </text>
        </svg>
      </button>
    </div>

    <div class="sep" />

    <!-- 编辑操作 -->
    <button
      class="t-btn"
      :disabled="!undoStackLength"
      :title="$t('screenshotEditor.undoShortcut')"
      @click="emit('undo')"
    >
      <Undo2 :size="13" />
    </button>
    <button
      class="t-btn"
      :disabled="!redoStackLength"
      :title="$t('screenshotEditor.redoShortcut')"
      @click="emit('redo')"
    >
      <Redo2 :size="13" />
    </button>
    <button
      class="t-btn"
      :disabled="!hasSelection"
      :title="$t('screenshotEditor.actions.delete')"
      @click="emit('delete')"
    >
      <Trash2 :size="13" />
    </button>
    <button
      class="t-btn"
      :disabled="!hasSelection"
      :title="$t('screenshotEditor.actions.bringForward')"
      @click="emit('bringForward')"
    >
      <BringToFront :size="13" />
    </button>
    <button
      class="t-btn"
      :disabled="!hasSelection"
      :title="$t('screenshotEditor.actions.sendBackward')"
      @click="emit('sendBackward')"
    >
      <SendToBack :size="13" />
    </button>
    <button
      class="t-btn"
      :disabled="!shapesLength"
      :title="$t('screenshotEditor.actions.clearAll')"
      @click="emit('clearAll')"
    >
      <Eraser :size="13" />
    </button>

    <div class="sep" />

    <div class="color-row">
      <button
        v-for="c in SCREENSHOT_COLORS"
        :key="c"
        class="cdot"
        :class="[{ active: currentColor === c }]"
        :style="{ background: c }"
        @click="currentColor = c"
      />
    </div>

    <div class="sep" />

    <AppSelect
      v-model="currentLineWidth"
      class="line-width-select"
      :options="lineWidthOptions"
      size="sm"
      :menu-width="60"
      :title="$t('screenshotEditor.lineWidth')"
    />

    <div class="sep" />

    <button class="t-btn" :disabled="viewScale <= 0.1" :title="$t('screenshotEditor.zoomOut')" @click="emit('zoomOut')">
      <ZoomOut :size="12" />
    </button>
    <span class="zoom-lbl" :title="$t('screenshotEditor.resetZoom')" @dblclick="emit('resetZoom')">{{ zoomPercent }}%</span>
    <button class="t-btn" :disabled="viewScale >= 8" :title="$t('screenshotEditor.zoomIn')" @click="emit('zoomIn')">
      <ZoomIn :size="12" />
    </button>

    <div class="toolbar-spacer" />

    <button class="t-btn act primary" :title="$t('screenshotEditor.copyHint')" @click="emit('copy')">
      <Check v-if="copiedField === 'copy'" :size="13" class="ok" /><Copy v-else :size="13" />
    </button>
    <button class="t-btn act" :disabled="isSaving" :title="$t('screenshotEditor.saveHint')" @click="emit('save')">
      <Check v-if="copiedField === 'save'" :size="13" class="ok" /><Download v-else :size="13" />
    </button>
    <button
      class="t-btn act"
      :title="$t('screenshotEditor.ocrRecognize')"
      :class="{ busy: isOcrBusy }"
      @click="emit('ocr')"
    >
      <ScanText :size="13" />
    </button>
  </div>
</template>

<style>
@import '../ScreenshotEditor.css';
</style>
