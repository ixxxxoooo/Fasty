<!-- @author ixxxxoooo -->
<!-- 钉住浮窗 — 只显示图片，悬停显示关闭按钮，原生拖拽，滚轮缩放 -->
<script setup lang="ts">
import { Check, Copy, Edit3, ScanText, X } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';
import { usePinView } from './composables/usePinView';

const { t } = useI18n();

const {
  loadFailed,
  onImageError,
  content,
  hovered,
  pinImgRef,
  imgNatural,
  isOcrBusy,
  showOcrPanel,
  ocrText,
  ocrBlocks,
  ocrSelected,
  ocrCopied,
  isImage,
  imageSrc,
  isFile,
  canReEdit,
  closePin,
  readImageSize,
  reEditImage,
  runOcr,
  copyOcrText,
  toggleOcrSelect,
  onWheel,
  escapeHtml,
} = usePinView();
</script>

<template>
  <!--
    使用 data-tauri-drag-region 实现原生拖拽，避免 JS 异步 setPosition 导致的"躲鼠标"问题
    按钮通过 -webkit-app-region: no-drag 排除拖拽区域
  -->
  <div
    class="pin-root"
    :class="[{ 'is-image': isImage }]"
    data-tauri-drag-region
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
    @wheel.prevent="onWheel"
  >
    <p v-if="loadFailed" class="image-load-error" role="alert">
      {{ t('common.imageLoadFailed') }}
    </p>
    <!-- 图片模式 -->
    <template v-else-if="isImage">
      <img
        ref="pinImgRef"
        :src="imageSrc"
        class="pin-img"
        draggable="false"
        data-tauri-drag-region
        @load="readImageSize"
        @error="onImageError"
      >
      <!-- OCR 文字块高亮：点击复制该块/选中块文本（Shift/Cmd 多选） -->
      <div v-if="ocrBlocks.length && showOcrPanel" class="pin-ocr-overlay" :class="{ dimmed: isOcrBusy }">
        <div
          v-for="(block, i) in ocrBlocks"
          :key="`${block.x}-${block.y}-${block.width}-${block.height}`"
          class="pin-ocr-block"
          :class="{ active: ocrSelected.includes(i) }"
          :style="{
            left: `${(block.x / imgNatural.w) * 100}%`,
            top: `${(block.y / imgNatural.h) * 100}%`,
            width: `${(block.width / imgNatural.w) * 100}%`,
            height: `${(block.height / imgNatural.h) * 100}%`,
          }"
          :title="block.text"
          @click.stop="toggleOcrSelect(i, $event)"
        />
      </div>
      <transition name="fade">
        <div v-show="hovered" class="hover-actions">
          <button v-if="canReEdit" class="ha-btn edit-ha" :title="t('pinView.reEditImage')" @click.stop="reEditImage">
            <Edit3 :size="12" />
          </button>
          <button class="ha-btn ocr-ha" :title="t('pinView.ocrRecognize')" @click.stop="runOcr">
            <ScanText :size="12" />
          </button>
          <button class="ha-btn close-ha" :title="t('pinView.closeHint')" @click.stop="closePin">
            <X :size="12" />
          </button>
        </div>
      </transition>
      <!-- OCR 结果浮层 -->
      <div v-if="showOcrPanel" class="pin-ocr-panel" @click.stop>
        <div class="ocr-p-head">
          <span class="ocr-p-title"><ScanText :size="10" /> {{ t('pinView.ocrResult') }}</span>
          <div class="ocr-p-actions">
            <button
              class="ocr-p-btn"
              :disabled="!ocrText || isOcrBusy"
              :title="t('common.copy')"
              @click="copyOcrText(ocrText)"
            >
              <Check v-if="ocrCopied" :size="10" class="ok" /><Copy v-else :size="10" />
            </button>
            <button class="ocr-p-btn" :title="t('common.close')" @click="showOcrPanel = false">
              <X :size="10" />
            </button>
          </div>
        </div>
        <div v-if="isOcrBusy" class="ocr-p-status">
          {{ t('pinView.ocrRecognizing') }}
        </div>
        <div v-else-if="!ocrText" class="ocr-p-status">
          {{ t('pinView.ocrNoText') }}
        </div>
        <textarea v-else class="ocr-p-text" readonly :value="ocrText" />
      </div>
    </template>

    <!-- 文本 / 文件模式 -->
    <template v-else>
      <div class="pin-bar" data-tauri-drag-region>
        <div class="pin-bar-spacer" data-tauri-drag-region />
        <button class="bar-btn" :title="t('pinView.closeHint')" @click.stop="closePin">
          <X :size="12" />
        </button>
      </div>
      <div class="pin-body">
        <div v-if="isFile" class="pin-file">
          <span>{{ content }}</span>
        </div>
        <pre v-else class="pin-text" v-html="escapeHtml(content)" />
      </div>
    </template>
  </div>
</template>

<style scoped>
@import './PinView.css';
</style>
