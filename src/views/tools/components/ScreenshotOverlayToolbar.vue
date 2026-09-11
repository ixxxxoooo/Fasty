<!-- @author ixxxxoooo -->
<!-- 截图冻结编辑层 — 悬浮编辑栏（原位 1:1 无缩放，去掉了缩放/字号控件） -->
<script setup lang="ts">
import type { Tool } from '../types';
import { Check, Copy, Download, Eraser, Pin, Redo2, ScanText, Undo2, X } from 'lucide-vue-next';
import { computed } from 'vue';
import AppSelect from '@/components/common/AppSelect.vue';
import { SCREENSHOT_COLORS } from '../composables/useScreenshotShapes';

const props = defineProps<{
  tools: ToolItem[]
  undoStackLength: number
  redoStackLength: number
  shapesLength: number
  lineWidthOptions: { value: number, label: string }[]
  copiedField: string
  isSaving: boolean
  isOcrBusy: boolean
}>();

const emit = defineEmits<{
  undo: []
  redo: []
  clearAll: []
  copy: []
  save: []
  pin: []
  ocr: []
  close: []
}>();

/** 悬浮栏展示的标注工具（省略 step，保持紧凑） */
const TOOL_KEYS: Tool[] = ['select', 'rect', 'circle', 'arrow', 'line', 'pen', 'text', 'highlight', 'mosaic'];

interface ToolItem {
  key: Tool
  icon: unknown
  label: string
}

const currentTool = defineModel<Tool>('currentTool', { required: true });
const currentColor = defineModel<string>('currentColor', { required: true });
const currentLineWidth = defineModel<number>('currentLineWidth', { required: true });

const shownTools = computed(() => props.tools.filter(t => TOOL_KEYS.includes(t.key)));
</script>

<template>
  <div class="overlay-toolbar">
    <div class="tool-group">
      <button
        v-for="tool in shownTools"
        :key="tool.key"
        class="t-btn"
        :class="[{ active: currentTool === tool.key }]"
        :title="tool.label"
        @click="currentTool = tool.key"
      >
        <component :is="tool.icon" v-if="tool.icon" :size="13" />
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

    <div class="toolbar-spacer" />

    <button class="t-btn act primary" :title="$t('screenshotOverlay.copy')" @click="emit('copy')">
      <Check v-if="copiedField === 'copy'" :size="13" class="ok" /><Copy v-else :size="13" />
    </button>
    <button class="t-btn act" :disabled="isSaving" :title="$t('screenshotOverlay.save')" @click="emit('save')">
      <Check v-if="copiedField === 'save'" :size="13" class="ok" /><Download v-else :size="13" />
    </button>
    <button class="t-btn act" :title="$t('screenshotOverlay.pin')" @click="emit('pin')">
      <Check v-if="copiedField === 'pin'" :size="13" class="ok" /><Pin v-else :size="13" />
    </button>
    <button class="t-btn act" :class="{ busy: isOcrBusy }" :title="$t('screenshotOverlay.ocr')" @click="emit('ocr')">
      <ScanText :size="13" />
    </button>
    <button class="t-btn act close" :title="$t('screenshotOverlay.close')" @click="emit('close')">
      <X :size="13" />
    </button>
  </div>
</template>

<style>
@import '../ScreenshotEditor.css';
@import '../ScreenshotOverlay.css';
</style>
