<!-- @author ixxxxoooo -->
<!-- 独立截图编辑器 — 固定工具栏 + 标注绑定缩放 + 原位精准钉住 + 钉住后关闭 -->
<script setup lang="ts">
import { Check, Pin, X } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useScopedTimeout } from '@/composables/useScopedTimeout';
import { COPY_FEEDBACK_DURATION_MS } from '@/utils/constants';
import OcrPanel from './components/OcrPanel.vue';
import ScreenshotToolbar from './components/ScreenshotToolbar.vue';
import { useScreenshotCanvas } from './composables/useScreenshotCanvas';
import { useScreenshotEditorHost } from './composables/useScreenshotEditorHost';
import { useScreenshotOcr } from './composables/useScreenshotOcr';
import { useScreenshotShapes } from './composables/useScreenshotShapes';
import { useScreenshotTranslate } from './composables/useScreenshotTranslate';

const route = useRoute();
const fromOverlay = computed(() => route.query.fromOverlay === '1' || route.query.fromOverlay === 'true');

const editFilePath = ref('');
const editImage = ref<HTMLImageElement | null>(null);
const imgW = ref(0);
const imgH = ref(0);
const dpr = ref(window.devicePixelRatio || 2);
const copiedField = ref('');
const isSaving = ref(false);

const shapesApi = useScreenshotShapes({ editImage, imgW, imgH, dpr });

// translate ↔ canvas 互相引用：先占位，再回填 redraw
const redrawBridge = { run: () => {} };
const translate = useScreenshotTranslate({
  editFilePath,
  editImage,
  onUpdated: () => redrawBridge.run(),
});
const { isTranslateBusy, translateActive, translatePatches, translateError, runTranslate } = translate;

const canvas = useScreenshotCanvas({
  shapesApi,
  editImage,
  imgW,
  imgH,
  dpr,
  translatePatches,
  onCropConfirm: rect => hostBridge.applyCrop(rect),
});
redrawBridge.run = () => canvas.redrawCanvas();
const { canvasRef, wrapRef, textInputRef } = canvas;

const {
  currentTool,
  currentColor,
  currentLineWidth,
  currentFontSize,
  currentArrowStyle,
  tools,
  undoStack,
  redoStack,
  shapes,
  lineWidthOptions,
  arrowStyleOptions,
} = shapesApi;

const {
  view,
  spaceDown,
  isPanning,
  zoomPercent,
  displayW,
  displayH,
  textInputVisible,
  textInputX,
  textInputY,
  textInputValue,
} = canvas;

const copiedTimeout = useScopedTimeout();
function showCopied(f: string) {
  copiedField.value = f;
  copiedTimeout.schedule(() => (copiedField.value = ''), COPY_FEEDBACK_DURATION_MS);
}

const ocr = useScreenshotOcr({ editFilePath, showCopied });
const {
  isOcrBusy,
  ocrPanelOpen,
  ocrText,
  ocrDisplayText,
  ocrBlocks,
  ocrSelected,
  ocrPanelWidth,
  isOcrTranslateBusy,
  ocrShowTranslated,
  ocrTranslateError,
  onOcrResizeStart,
  runOcr,
  copyOcrText,
  translateOcrPanel,
  toggleOcrSelect,
} = ocr;

const hostBridge = { applyCrop: async (_rect: { x: number, y: number, width: number, height: number }) => {} };

const host = useScreenshotEditorHost({
  editFilePath,
  editImage,
  imgW,
  imgH,
  dpr,
  isSaving,
  copiedField,
  shapes: shapesApi,
  canvas,
  canvasRef,
  wrapRef,
  showCopied,
  getTranslatePatches: () => translatePatches.value,
  fromOverlay,
});
hostBridge.applyCrop = rect => host.applyCrop(rect);

const { loadFailed, markInteracted } = host;

// 任意标注 / 换工具 / OCR / 翻译 都视为已操作，空格不再缩回浮层
watch(
  shapes,
  () => {
    if (shapes.value.length)
      markInteracted();
  },
  { deep: true },
);
watch(currentTool, (tool) => {
  if (tool !== 'select')
    markInteracted();
});
watch(ocrPanelOpen, (open) => {
  if (open)
    markInteracted();
});
watch(translateActive, (active) => {
  if (active)
    markInteracted();
});

const f = route.query.file;
host.setupLifecycle(typeof f === 'string' && f ? f : undefined);
</script>

<template>
  <div class="editor-root">
    <div class="titlebar" data-tauri-drag-region>
      <span class="title-text" data-tauri-drag-region>{{ $t('screenshotEditor.title') }}</span>
      <div class="titlebar-spacer" data-tauri-drag-region />
      <button
        class="tb-btn pin-btn"
        :class="{ done: copiedField === 'pin' }"
        :title="$t('screenshotEditor.pinToDesktop')"
        @click="host.pinInPlace"
      >
        <Check v-if="copiedField === 'pin'" :size="11" /><Pin v-else :size="11" />
      </button>
      <button class="tb-btn close-btn" :title="$t('screenshotEditor.closeEsc')" @click="host.closeEditor">
        <X :size="11" />
      </button>
    </div>

    <ScreenshotToolbar
      v-model:current-tool="currentTool"
      v-model:current-color="currentColor"
      v-model:current-line-width="currentLineWidth"
      v-model:current-arrow-style="currentArrowStyle"
      :tools="tools"
      :undo-stack-length="undoStack.length"
      :redo-stack-length="redoStack.length"
      :shapes-length="shapes.length"
      :line-width-options="lineWidthOptions"
      :arrow-style-options="arrowStyleOptions"
      :view-scale="view.scale"
      :zoom-percent="zoomPercent"
      :copied-field="copiedField"
      :is-saving="isSaving"
      :is-ocr-busy="isOcrBusy"
      :is-translate-busy="isTranslateBusy"
      :translate-active="translateActive"
      @undo="host.handleUndo"
      @redo="host.handleRedo"
      @clear-all="host.handleClearAll"
      @zoom-out="canvas.setZoom(view.scale - 0.1)"
      @zoom-in="canvas.setZoom(view.scale + 0.1)"
      @reset-zoom="canvas.resetZoom"
      @copy="host.copyToClipboard"
      @save="host.saveFile"
      @ocr="runOcr"
      @translate="runTranslate"
    />

    <p v-if="loadFailed" class="image-load-error" role="alert">
      {{ $t('common.imageLoadFailed') }}
    </p>
    <p v-else-if="translateError" class="image-load-error" role="status">
      {{ translateError }}
    </p>
    <div class="editor-body">
      <div ref="wrapRef" class="canvas-wrap" :class="{ panning: spaceDown || isPanning }" @wheel="canvas.onCanvasWheel">
        <div
          class="canvas-stage"
          :style="{
            width: `${displayW}px`,
            height: `${displayH}px`,
            transform: `translate(${view.offsetX}px, ${view.offsetY}px)`,
          }"
        >
          <canvas
            ref="canvasRef"
            class="canvas"
            :class="{ crosshair: currentTool !== 'select' && !spaceDown }"
            :data-tauri-drag-region="currentTool === 'select' && !spaceDown ? '' : undefined"
            @pointerdown="canvas.onMouseDown"
            @pointermove="canvas.onMouseMove"
            @pointerup="canvas.onMouseUp"
            @pointercancel="canvas.onMouseUp"
            @lostpointercapture="canvas.onMouseUp"
          />
          <div v-if="ocrBlocks.length && ocrPanelOpen" class="ocr-overlay" :class="{ dimmed: isOcrBusy }">
            <div
              v-for="(block, i) in ocrBlocks"
              :key="`${block.x}-${block.y}-${block.width}-${block.height}`"
              class="ocr-block"
              :class="{ active: ocrSelected.includes(i) }"
              :style="{
                left: `${(block.x / imgW) * 100}%`,
                top: `${(block.y / imgH) * 100}%`,
                width: `${(block.width / imgW) * 100}%`,
                height: `${(block.height / imgH) * 100}%`,
              }"
              :title="block.text"
              @mousedown.stop
              @click="toggleOcrSelect(i, $event)"
            />
          </div>
          <input
            v-if="textInputVisible"
            ref="textInputRef"
            v-model="textInputValue"
            class="text-overlay"
            :style="{
              left: `${textInputX}px`,
              top: `${textInputY - 10}px`,
              color: currentColor,
              fontSize: `${currentFontSize}px`,
            }"
            :placeholder="$t('screenshotEditor.textPlaceholder')"
            @keydown.enter="canvas.confirmText"
            @keydown.escape="textInputVisible = false"
            @blur="canvas.confirmText"
          >
        </div>
      </div>

      <OcrPanel
        v-model:open="ocrPanelOpen"
        :panel-width="ocrPanelWidth"
        :ocr-text="ocrText"
        :display-text="ocrDisplayText"
        :is-ocr-busy="isOcrBusy"
        :is-translate-busy="isOcrTranslateBusy"
        :show-translated="ocrShowTranslated"
        :translate-error="ocrTranslateError"
        :has-blocks="ocrBlocks.length > 0"
        :copied-field="copiedField"
        @resize-start="onOcrResizeStart"
        @copy-all="copyOcrText(ocrDisplayText)"
        @translate="translateOcrPanel"
      />
    </div>
  </div>
</template>

<style>
@import './ScreenshotEditor.css';
</style>
