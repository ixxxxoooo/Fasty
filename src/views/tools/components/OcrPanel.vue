<!-- @author ixxxxoooo -->
<!-- 截图编辑器 — OCR 结果面板 -->
<script setup lang="ts">
import { Check, ScanText } from 'lucide-vue-next';

defineProps<{
  panelWidth: number
  ocrText: string
  isOcrBusy: boolean
  hasBlocks: boolean
  copiedField: string
}>();

const emit = defineEmits<{
  resizeStart: [event: MouseEvent]
  copyAll: []
}>();

const open = defineModel<boolean>('open', { required: true });
</script>

<template>
  <div v-if="open" class="ocr-panel" :style="{ width: `${panelWidth}px` }">
    <div class="ocr-resizer" :title="$t('screenshotEditor.ocrResizeHint')" @mousedown="emit('resizeStart', $event)" />
    <div class="ocr-header">
      <span class="ocr-title">
        <ScanText :size="11" />
        {{ $t('screenshotEditor.ocrResult') }}
      </span>
      <button class="ocr-copy" :disabled="!ocrText || isOcrBusy" @click="emit('copyAll')">
        <Check v-if="copiedField === 'ocr'" :size="11" class="ok" />{{ $t('common.copy') }}
      </button>
      <button class="ocr-close" :title="$t('common.close')" @click="open = false">
        ✕
      </button>
    </div>
    <div v-if="isOcrBusy" class="ocr-status">
      {{ $t('screenshotEditor.ocrRecognizing') }}
    </div>
    <div v-else-if="!ocrText" class="ocr-status">
      {{ $t('screenshotEditor.ocrNoText') }}
    </div>
    <textarea v-else class="ocr-text" readonly :value="ocrText" :placeholder="$t('screenshotEditor.ocrClickHint')" />
    <div v-if="hasBlocks" class="ocr-hint">
      {{ $t('screenshotEditor.ocrClickHint') }}
    </div>
  </div>
</template>

<style>
@import '../ScreenshotEditor.css';
</style>
