<!-- @author ixxxxoooo -->
<!-- 截图编辑器 — 固定工具栏 -->
<script setup lang="ts">
import type { ArrowStyle, Tool } from '../types';
import { Check, Copy, Download, Languages, Redo2, ScanText, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-vue-next';
import AppSelect from '@/components/common/AppSelect.vue';
import { SCREENSHOT_COLORS } from '../composables/useScreenshotShapes';

interface ToolItem {
  key: Tool
  icon: unknown
  label: string
}

defineProps<{
  tools: ToolItem[]
  undoStackLength: number
  redoStackLength: number
  shapesLength: number
  lineWidthOptions: { value: number, label: string }[]
  arrowStyleOptions: { value: ArrowStyle, label: string }[]
  viewScale: number
  zoomPercent: number
  copiedField: string
  isSaving: boolean
  isOcrBusy: boolean
  isTranslateBusy: boolean
  translateActive: boolean
}>();

const emit = defineEmits<{
  undo: []
  redo: []
  clearAll: []
  zoomOut: []
  zoomIn: []
  resetZoom: []
  copy: []
  save: []
  ocr: []
  translate: []
}>();

const currentTool = defineModel<Tool>('currentTool', { required: true });
const currentColor = defineModel<string>('currentColor', { required: true });
const currentLineWidth = defineModel<number>('currentLineWidth', { required: true });
const currentArrowStyle = defineModel<ArrowStyle>('currentArrowStyle', { required: true });
</script>

<template>
  <div class="toolbar">
    <div class="tool-group">
      <button
        v-for="tool in tools"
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
      :disabled="!shapesLength"
      :title="$t('screenshotEditor.actions.clearAll')"
      @click="emit('clearAll')"
    >
      <Trash2 :size="13" />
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
      :title="$t('screenshotEditor.lineWidth')"
    />

    <AppSelect
      v-if="currentTool === 'arrow'"
      v-model="currentArrowStyle"
      class="arrow-style-select"
      :options="arrowStyleOptions"
      size="sm"
      :menu-width="140"
      :title="$t('screenshotEditor.arrowStyle')"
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
    <button
      class="t-btn act"
      :title="$t('screenshotEditor.translateInPlace')"
      :class="{ busy: isTranslateBusy, active: translateActive }"
      @click="emit('translate')"
    >
      <Languages :size="13" />
    </button>
  </div>
</template>

<style>
@import '../ScreenshotEditor.css';
</style>
