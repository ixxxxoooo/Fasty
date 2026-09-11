<!-- @author ixxxxoooo -->
<!-- 独立截图编辑器 — 固定工具栏 + 标注绑定缩放 + 原位精准钉住 + 钉住后关闭 -->
<script setup lang="ts">
import { Check, Pin, X } from 'lucide-vue-next';
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import OcrPanel from './components/OcrPanel.vue';
import ScreenshotToolbar from './components/ScreenshotToolbar.vue';
import ShapePropertyPanel from './components/ShapePropertyPanel.vue';
import { useScreenshotCanvas } from './composables/useScreenshotCanvas';
import { useScreenshotEditorHost } from './composables/useScreenshotEditorHost';
import { useScreenshotOcr } from './composables/useScreenshotOcr';
import { useScreenshotShapes } from './composables/useScreenshotShapes';

const route = useRoute();

const editFilePath = ref('');
const editImage = ref<HTMLImageElement | null>(null);
const imgW = ref(0);
const imgH = ref(0);
const dpr = ref(window.devicePixelRatio || 2);
const copiedField = ref('');
const isSaving = ref(false);

const shapesApi = useScreenshotShapes({ editImage, imgW, imgH, dpr });
const canvas = useScreenshotCanvas({ shapesApi, editImage, imgW, imgH, dpr });
const { canvasRef, wrapRef, textInputRef, selectOverShape, selectCursor } = canvas;

const {
  currentTool,
  currentColor,
  currentLineWidth,
  currentFontSize,
  currentFill,
  currentFillAlpha,
  currentArrowSize,
  currentFontFamily,
  currentTextBackground,
  currentHighlightAlpha,
  currentMosaicMode,
  currentMosaicBlockSize,
  tools,
  undoStack,
  redoStack,
  shapes,
  lineWidthOptions,
  selectedShape,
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

function showCopied(f: string) {
  copiedField.value = f;
  setTimeout(() => (copiedField.value = ''), 1500);
}

const ocr = useScreenshotOcr({ editFilePath, showCopied });
const {
  isOcrBusy,
  ocrPanelOpen,
  ocrText,
  ocrBlocks,
  ocrSelected,
  ocrPanelWidth,
  onOcrResizeStart,
  runOcr,
  copyOcrText,
  toggleOcrSelect,
} = ocr;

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
});

const { loadFailed } = host;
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
      :tools="tools"
      :undo-stack-length="undoStack.length"
      :redo-stack-length="redoStack.length"
      :shapes-length="shapes.length"
      :has-selection="selectedShape !== null"
      :line-width-options="lineWidthOptions"
      :view-scale="view.scale"
      :zoom-percent="zoomPercent"
      :copied-field="copiedField"
      :is-saving="isSaving"
      :is-ocr-busy="isOcrBusy"
      @undo="host.handleUndo"
      @redo="host.handleRedo"
      @delete="host.handleDelete"
      @bring-forward="host.handleBringForward"
      @send-backward="host.handleSendBackward"
      @clear-all="host.handleClearAll"
      @zoom-out="canvas.setZoom(view.scale - 0.1)"
      @zoom-in="canvas.setZoom(view.scale + 0.1)"
      @reset-zoom="canvas.resetZoom"
      @copy="host.copyToClipboard"
      @save="host.saveFile"
      @ocr="runOcr"
    />

    <ShapePropertyPanel
      v-model:current-tool="currentTool"
      v-model:current-color="currentColor"
      v-model:current-fill="currentFill"
      v-model:current-fill-alpha="currentFillAlpha"
      v-model:current-arrow-size="currentArrowSize"
      v-model:current-font-size="currentFontSize"
      v-model:current-font-family="currentFontFamily"
      v-model:current-text-background="currentTextBackground"
      v-model:current-highlight-alpha="currentHighlightAlpha"
      v-model:current-mosaic-mode="currentMosaicMode"
      v-model:current-mosaic-block-size="currentMosaicBlockSize"
    />

    <p v-if="loadFailed" class="image-load-error" role="alert">
      {{ $t('common.imageLoadFailed') }}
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
            :style="{ cursor: selectCursor() ?? (currentTool !== 'select' || spaceDown ? 'crosshair' : 'default') }"
            :data-tauri-drag-region="currentTool === 'select' && !spaceDown && !selectOverShape ? '' : undefined"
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
        :is-ocr-busy="isOcrBusy"
        :has-blocks="ocrBlocks.length > 0"
        :copied-field="copiedField"
        @resize-start="onOcrResizeStart"
        @copy-all="copyOcrText(ocrText)"
      />
    </div>
  </div>
</template>

<style>
@import './ScreenshotEditor.css';
</style>
