<!-- @author ixxxxoooo -->
<!-- 截图冻结编辑层 — 原位 1:1 冻结画面 + 悬浮编辑栏（标注/撤销重做/复制/保存/钉住/OCR） -->
<script setup lang="ts">
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import OcrPanel from './components/OcrPanel.vue';
import ScreenshotOverlayToolbar from './components/ScreenshotOverlayToolbar.vue';
import { useScreenshotCanvas } from './composables/useScreenshotCanvas';
import { useScreenshotOcr } from './composables/useScreenshotOcr';
import { useScreenshotOverlayHost } from './composables/useScreenshotOverlayHost';
import { useScreenshotShapes } from './composables/useScreenshotShapes';

const route = useRoute();

const editFilePath = ref('');
const editImage = ref<HTMLImageElement | null>(null);
const imgW = ref(0);
const imgH = ref(0);
const dpr = ref(window.devicePixelRatio || 2);
const copiedField = ref('');
const isSaving = ref(false);

const q = route.query;
const queryW = Number(q.w) || 0;
const queryH = Number(q.h) || 0;

const shapesApi = useScreenshotShapes({ editImage, imgW, imgH, dpr });
const canvas = useScreenshotCanvas({ shapesApi, editImage, imgW, imgH, dpr });
const { canvasRef, wrapRef, textInputRef, displayW, displayH } = canvas;

const {
  currentTool,
  currentColor,
  currentLineWidth,
  currentFontSize,
  tools,
  undoStack,
  redoStack,
  shapes,
  lineWidthOptions,
} = shapesApi;

const { spaceDown, textInputVisible, textInputX, textInputY, textInputValue } = canvas;

function showCopied(field: string): void {
  copiedField.value = field;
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

const host = useScreenshotOverlayHost({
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
  showCopied,
});

const f = q.file;
host.setupLifecycle(typeof f === 'string' && f ? f : undefined);
</script>

<template>
  <div class="overlay-root">
    <div
      ref="wrapRef"
      class="canvas-wrap"
      :class="{ panning: spaceDown }"
      :style="{ width: `${queryW}px`, height: `${queryH}px` }"
    >
      <div
        class="canvas-stage"
        :style="{
          width: `${displayW}px`,
          height: `${displayH}px`,
          transform: `translate(${canvas.view.offsetX}px, ${canvas.view.offsetY}px)`,
        }"
      >
        <canvas
          ref="canvasRef"
          class="canvas"
          :class="{ crosshair: currentTool !== 'select' && !spaceDown }"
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

    <ScreenshotOverlayToolbar
      v-model:current-tool="currentTool"
      v-model:current-color="currentColor"
      v-model:current-line-width="currentLineWidth"
      :tools="tools"
      :undo-stack-length="undoStack.length"
      :redo-stack-length="redoStack.length"
      :shapes-length="shapes.length"
      :line-width-options="lineWidthOptions"
      :copied-field="copiedField"
      :is-saving="isSaving"
      :is-ocr-busy="isOcrBusy"
      @undo="host.handleUndo"
      @redo="host.handleRedo"
      @clear-all="host.handleClearAll"
      @copy="host.copyToClipboard"
      @save="host.saveFile"
      @pin="host.pinInPlace"
      @ocr="runOcr"
      @close="host.closeOverlay"
    />
  </div>
</template>

<style>
@import './ScreenshotEditor.css';
@import './ScreenshotOverlay.css';
</style>
