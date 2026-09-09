<!-- @author ixxxxoooo -->
<!-- OCR 文字识别插件 — 截图/粘贴/选图一键提取文字，支持文字块高亮 -->
<script setup lang="ts">
import type { Ref } from 'vue';
import { Check, ClipboardPaste, Copy, FolderOpen, Languages, Loader2, Scan, ScanText, Trash2 } from 'lucide-vue-next';
import { computed, inject, nextTick } from 'vue';
import { useOcrBlocks } from './composables/useOcrBlocks';
import { useOcrLifecycle } from './composables/useOcrLifecycle';
import { useOcrRecognition } from './composables/useOcrRecognition';

const initialCommand = inject<Ref<string>>('initialCommand');

/** 延迟绑定 blockApi，避免与 recognition 循环依赖 */
let blockApi!: ReturnType<typeof useOcrBlocks>;

const recognition = useOcrRecognition({
  onBeforeRecognize: () => blockApi.resetBlockSelection(),
  onAfterRecognize: async () => {
    await nextTick();
    blockApi.updateImageLayout();
  },
});

blockApi = useOcrBlocks(recognition);

const {
  imagePreviewSrc,
  isRecognizing,
  isCapturing,
  copiedHint,
  errorMsg,
  recognizeTime,
  fullText,
  blocks,
  hasImage,
  hasResult,
  captureAndRecognize,
  pasteAndRecognize,
  pickFileAndRecognize,
  copyText,
  clearCopyTimer,
} = recognition;

const {
  hoveredBlockIdx,
  selectedBlocks,
  imageContainerRef,
  imageRef,
  toggleBlockSelection,
  copyBlock,
  updateImageLayout,
  blockStyle,
  clearBlocksOnReset,
} = blockApi;

const selectedText = computed(() => blockApi.getSelectedText(fullText.value));

function handleClearResult(): void {
  recognition.clearResult();
  clearBlocksOnReset();
}

function handleCopyText(text?: string): Promise<void> {
  return copyText(text, selectedText.value);
}

function handleTranslateResult(): void {
  void recognition.translateResult(selectedText.value);
}

useOcrLifecycle({
  initialCommand,
  recognition,
  imageContainerRef,
  updateImageLayout,
  clearCopyTimer,
  resetBlockSelection: () => blockApi.resetBlockSelection(),
});
</script>

<template>
  <div class="ocr-plugin">
    <!-- 顶部操作栏 -->
    <div class="toolbar">
      <button class="tool-btn primary" :disabled="isCapturing || isRecognizing" @click="captureAndRecognize">
        <Scan :size="15" />
        <span>{{ $t('ocr.captureOcr') }}</span>
      </button>
      <button class="tool-btn" :disabled="isRecognizing" @click="pasteAndRecognize">
        <ClipboardPaste :size="15" />
        <span>{{ $t('ocr.pasteOcr') }}</span>
      </button>
      <button class="tool-btn" :disabled="isRecognizing" @click="pickFileAndRecognize">
        <FolderOpen :size="15" />
        <span>{{ $t('ocr.fileOcr') }}</span>
      </button>
      <div class="toolbar-spacer" />
      <button v-if="hasImage" class="tool-btn-icon" :title="$t('ocr.clear')" @click="handleClearResult">
        <Trash2 :size="14" />
      </button>
    </div>

    <!-- 主体区域 -->
    <div class="main-body">
      <!-- 左侧：图片预览 + 文字块高亮 -->
      <div ref="imageContainerRef" class="preview-panel">
        <template v-if="hasImage">
          <!-- 图片 -->
          <img ref="imageRef" :src="imagePreviewSrc" class="preview-img" draggable="false" @load="updateImageLayout">
          <!-- 文字块叠加层 -->
          <div
            v-for="(block, idx) in blocks"
            :key="`${block.x}-${block.y}-${block.width}-${block.height}`"
            class="ocr-block-overlay"
            :class="[
              {
                hovered: hoveredBlockIdx === idx,
                selected: selectedBlocks.has(idx),
              },
            ]"
            :style="blockStyle(block)"
            :title="block.text"
            @mouseenter="hoveredBlockIdx = idx"
            @mouseleave="hoveredBlockIdx = -1"
            @click.stop="toggleBlockSelection(idx)"
            @dblclick.stop="copyBlock(idx, handleCopyText)"
          />
          <!-- 加载遮罩 -->
          <div v-if="isRecognizing" class="recognizing-overlay">
            <Loader2 :size="24" class="spin" />
            <span>{{ $t('ocr.recognizing') }}</span>
          </div>
        </template>

        <!-- 空状态 -->
        <div v-else class="preview-empty">
          <ScanText :size="36" class="empty-icon" />
          <p class="empty-title">
            {{ $t('ocr.emptyTitle') }}
          </p>
          <p class="empty-hint">
            {{ $t('ocr.emptyHint') }}
          </p>
        </div>
      </div>

      <!-- 右侧：识别结果 -->
      <div class="result-panel">
        <div class="result-header">
          <div class="result-title-row">
            <ScanText :size="13" />
            <span class="result-title">{{ $t('ocr.resultTitle') }}</span>
            <span v-if="recognizeTime > 0" class="result-time">{{ recognizeTime }}ms</span>
          </div>
          <div v-if="hasResult" class="result-actions">
            <button class="action-btn" :title="$t('common.copy')" @click="handleCopyText()">
              <Check v-if="copiedHint" :size="12" class="copied-icon" />
              <Copy v-else :size="12" />
              <span>{{ copiedHint ? $t('ocr.copied') : $t('common.copy') }}</span>
            </button>
            <button class="action-btn" :title="$t('ocr.translate')" @click="handleTranslateResult">
              <Languages :size="12" />
              <span>{{ $t('ocr.translate') }}</span>
            </button>
          </div>
        </div>

        <!-- 识别中 -->
        <div v-if="isRecognizing && !hasResult" class="result-loading">
          <Loader2 :size="16" class="spin" />
          <span>{{ $t('ocr.recognizing') }}</span>
        </div>

        <!-- 错误提示 -->
        <div v-else-if="errorMsg && !hasResult" class="result-error">
          <span>{{ errorMsg }}</span>
        </div>

        <!-- 识别结果文本 -->
        <textarea
          v-else-if="hasResult"
          class="result-text"
          :value="selectedText"
          readonly
          :placeholder="$t('ocr.resultPlaceholder')"
        />

        <!-- 空白提示 -->
        <div v-else class="result-empty">
          <p>{{ $t('ocr.resultEmpty') }}</p>
        </div>

        <!-- 底部统计 -->
        <div v-if="hasResult" class="result-footer">
          <span class="stat">{{ $t('ocr.blockCount', { n: blocks.length }) }}</span>
          <span class="stat">{{ $t('ocr.charCount', { n: fullText.length }) }}</span>
          <span v-if="selectedBlocks.size > 0" class="stat highlight">
            {{ $t('ocr.selectedBlocks', { n: selectedBlocks.size }) }}
          </span>
        </div>
      </div>
    </div>

    <!-- 底部状态栏 -->
    <div class="status-bar">
      <span v-if="hasResult" class="status-hint">
        {{ $t('ocr.clickBlockHint') }}
      </span>
      <span v-else class="status-hint">
        {{ $t('ocr.statusHint') }}
      </span>
    </div>
  </div>
</template>

<style scoped>
@import './OcrPlugin.css';
</style>
