<!-- @author ixxxxoooo -->
<!-- 截图编辑器 — OCR 结果面板 -->
<script setup lang="ts">
import { Check, Languages, ScanText } from 'lucide-vue-next';

defineProps<{
  panelWidth: number
  ocrText: string
  displayText: string
  isOcrBusy: boolean
  isTranslateBusy: boolean
  showTranslated: boolean
  translateError: string
  hasBlocks: boolean
  copiedField: string
}>();

const emit = defineEmits<{
  resizeStart: [event: MouseEvent]
  copyAll: []
  translate: []
}>();

const open = defineModel<boolean>('open', { required: true });
</script>

<template>
  <div v-if="open" class="ocr-panel" :style="{ width: `${panelWidth}px` }">
    <div class="ocr-resizer" :title="$t('screenshotEditor.ocrResizeHint')" @mousedown="emit('resizeStart', $event)" />
    <div class="ocr-header">
      <span class="ocr-title">
        <ScanText :size="11" />
        {{ showTranslated ? $t('screenshotEditor.ocrTranslated') : $t('screenshotEditor.ocrResult') }}
      </span>
      <button
        class="ocr-copy"
        :class="{ active: showTranslated }"
        :disabled="!ocrText || isOcrBusy || isTranslateBusy"
        :title="showTranslated ? $t('screenshotEditor.ocrShowOriginal') : $t('screenshotEditor.ocrTranslate')"
        @click="emit('translate')"
      >
        <Languages :size="11" />
        {{
          isTranslateBusy
            ? $t('screenshotEditor.ocrTranslating')
            : showTranslated
              ? $t('screenshotEditor.ocrShowOriginal')
              : $t('screenshotEditor.ocrTranslate')
        }}
      </button>
      <button class="ocr-copy" :disabled="!displayText || isOcrBusy" @click="emit('copyAll')">
        <Check v-if="copiedField === 'ocr'" :size="11" class="ok" />{{ $t('common.copy') }}
      </button>
      <button class="ocr-close" :title="$t('common.close')" @click="open = false">
        ✕
      </button>
    </div>
    <div v-if="isOcrBusy" class="ocr-status">
      {{ $t('screenshotEditor.ocrRecognizing') }}
    </div>
    <div v-else-if="isTranslateBusy" class="ocr-status">
      {{ $t('screenshotEditor.ocrTranslating') }}
    </div>
    <div v-else-if="translateError" class="ocr-status ocr-error">
      {{ translateError }}
    </div>
    <div v-else-if="!ocrText" class="ocr-status">
      {{ $t('screenshotEditor.ocrNoText') }}
    </div>
    <textarea
      v-else
      class="ocr-text"
      readonly
      :value="displayText"
      :placeholder="$t('screenshotEditor.ocrClickHint')"
    />
    <div v-if="hasBlocks && !showTranslated" class="ocr-hint">
      {{ $t('screenshotEditor.ocrClickHint') }}
    </div>
  </div>
</template>

<style>
@import '../ScreenshotEditor.css';
</style>
