<!-- @author ixxxxoooo -->
<!-- 截图工具首页 — 快捷截图 + 历史列表(键盘导航) + 预览 + 编辑/钉住 -->
<script setup lang="ts">
import type { Ref } from 'vue';
import {
  AppWindow,
  Camera,
  Check,
  ImageIcon,
  Loader2,
  Monitor,
  Pencil,
  Pin,
  Scan,
  ScanText,
  Settings,
  Trash2,
  X,
} from 'lucide-vue-next';
import { inject } from 'vue';
import AppSelect from '@/components/common/AppSelect.vue';
import { useScreenshotCapture } from './composables/useScreenshotCapture';
import { useScreenshotHistory } from './composables/useScreenshotHistory';
import { useScreenshotKeyboard } from './composables/useScreenshotKeyboard';
import { useScreenshotLifecycle } from './composables/useScreenshotLifecycle';
import { useScreenshotOcr } from './composables/useScreenshotOcr';
import { useScreenshotSettings } from './composables/useScreenshotSettings';

const initialCommand = inject<Ref<string>>('initialCommand');

const {
  history,
  previewRecord,
  previewDataUrl,
  isLoadingPreview,
  selectedIdx,
  historyListRef,
  loadHistory,
  deleteRecord,
  selectAndPreview,
} = useScreenshotHistory();

const { isCapturing, doCapture, openInEditor, pinRecord, convertScreenshot } = useScreenshotCapture({ loadHistory });

const {
  ocrResult,
  isOcrLoading,
  showOcrPanel,
  ocrCopied,
  ocrPanelWidth,
  ocrFromPreview,
  copyOcrResult,
  onOcrResizeStart,
} = useScreenshotOcr();

const {
  showSettings,
  historyDays,
  afterCapture,
  afterCaptureOptions,
  editorPlacement,
  editorPlacementOptions,
  saveHistoryDays,
  saveAfterCapture,
  saveEditorPlacement,
  clearHistory,
  loadSettings,
} = useScreenshotSettings({
  history,
  previewRecord,
  selectedIdx,
});

const { onKeyDown } = useScreenshotKeyboard({
  history,
  selectedIdx,
  previewRecord,
  selectAndPreview,
  deleteRecord,
  openInEditor,
});

useScreenshotLifecycle({
  initialCommand,
  loadSettings,
  loadHistory,
  selectAndPreview,
  historyLength: () => history.value.length,
  doCapture,
  onKeyDown,
});
</script>

<template>
  <div class="screenshot-plugin">
    <!-- 截图按钮 -->
    <div class="capture-row">
      <button class="cap-btn primary" :disabled="isCapturing" @click="doCapture('area')">
        <Scan :size="16" /><span>{{ $t('screenshot.area') }}</span>
      </button>
      <button class="cap-btn" :disabled="isCapturing" @click="doCapture('window')">
        <AppWindow :size="16" /><span>{{ $t('screenshot.window') }}</span>
      </button>
      <button class="cap-btn" :disabled="isCapturing" @click="doCapture('fullscreen')">
        <Monitor :size="16" /><span>{{ $t('screenshot.fullscreen') }}</span>
      </button>
    </div>

    <div v-if="isCapturing" class="capturing-hint">
      <Loader2 :size="13" class="spin" /> {{ $t('screenshot.capturing') }}
    </div>

    <!-- 主体：左侧历史列表 + 右侧预览 -->
    <div class="body">
      <!-- 历史列表 -->
      <div class="history-col">
        <div class="history-head">
          <span class="h-title">{{ $t('screenshot.historyCount', { n: history.length }) }}</span>
          <button class="icon-btn" :title="$t('screenshot.settings')" @click="showSettings = !showSettings">
            <Settings :size="12" />
          </button>
        </div>

        <div v-if="showSettings" class="settings-panel">
          <div class="s-row s-row-stack">
            <span>{{ $t('screenshot.afterCapture') }}</span>
            <AppSelect
              v-model="afterCapture"
              :options="afterCaptureOptions"
              size="sm"
              :menu-width="220"
              @change="saveAfterCapture"
            />
          </div>
          <div class="s-row s-row-stack">
            <span>{{ $t('screenshot.editorPlacement') }}</span>
            <AppSelect
              v-model="editorPlacement"
              :options="editorPlacementOptions"
              size="sm"
              :menu-width="220"
              @change="saveEditorPlacement"
            />
          </div>
          <div class="s-row">
            <span>{{ $t('screenshot.retentionDays') }}</span><input
              v-model.number="historyDays"
              type="number"
              min="1"
              max="365"
              class="s-input"
              @change="saveHistoryDays"
            >
          </div>
          <div class="s-row">
            <span>{{ $t('screenshot.clearAll') }}</span><button class="s-btn" @click="clearHistory">
              {{ $t('common.clear') }}
            </button>
          </div>
        </div>

        <div v-if="history.length > 0" ref="historyListRef" class="history-list" tabindex="-1">
          <div
            v-for="(record, idx) in history"
            :key="record.id"
            class="h-item"
            :class="[{ active: selectedIdx === idx }]"
            @click="selectAndPreview(idx)"
          >
            <img :src="`data:image/png;base64,${record.thumbnail}`" class="h-thumb">
            <div class="h-info">
              <span class="h-size">{{ record.width }}×{{ record.height }}</span>
              <span class="h-time">{{ record.created_at.slice(5, 16) }}</span>
            </div>
            <button class="h-del" :title="$t('common.delete')" @click="deleteRecord(record.id, $event)">
              <Trash2 :size="11" />
            </button>
          </div>
        </div>
        <div v-else class="empty">
          <Camera :size="18" /><span>{{ $t('screenshot.noHistory') }}</span>
        </div>
      </div>

      <!-- 预览区域 -->
      <div class="preview-col">
        <template v-if="previewRecord">
          <div class="preview-wrap">
            <img v-if="!isLoadingPreview" :src="previewDataUrl" class="preview-img">
            <div v-else class="preview-loading">
              <Loader2 :size="20" class="spin" />
            </div>
          </div>
          <div class="preview-actions">
            <span class="preview-meta">{{ previewRecord.width }}×{{ previewRecord.height }}</span>
            <div class="action-btns">
              <button
                class="p-btn"
                :title="$t('screenshot.ocr')"
                :disabled="isOcrLoading"
                @click="ocrFromPreview(previewRecord)"
              >
                <ScanText :size="13" />
              </button>
              <button
                class="p-btn"
                :title="$t('screenshot.convertJpg')"
                @click="convertScreenshot(previewRecord, 'jpg')"
              >
                <ImageIcon :size="13" />
              </button>
              <button class="p-btn" :title="$t('screenshot.edit')" @click="openInEditor(previewRecord)">
                <Pencil :size="13" />
              </button>
              <button class="p-btn" :title="$t('screenshot.pinToDesktop')" @click="pinRecord(previewRecord)">
                <Pin :size="13" />
              </button>
            </div>
          </div>
          <!-- OCR 结果：右侧弹出，可拖拽调宽 -->
          <aside v-if="showOcrPanel" class="ocr-panel" :style="{ width: `${ocrPanelWidth}px` }">
            <div class="ocr-resizer" :title="$t('screenshot.ocrResizeHint')" @mousedown="onOcrResizeStart" />
            <div class="ocr-header">
              <span class="ocr-title">
                <ScanText :size="11" />
                {{ $t('screenshot.ocrResult') }}
              </span>
              <button
                class="ocr-copy"
                :disabled="!ocrResult || isOcrLoading"
                :title="$t('common.copy')"
                @click="copyOcrResult"
              >
                <Check v-if="ocrCopied" :size="11" class="copied-icon" />
                <span>{{ ocrCopied ? $t('common.copied') : $t('common.copy') }}</span>
              </button>
              <button class="ocr-close" :title="$t('common.close')" @click="showOcrPanel = false">
                <X :size="12" />
              </button>
            </div>
            <div v-if="isOcrLoading" class="ocr-loading">
              <Loader2 :size="13" class="spin" />
              {{ $t('screenshot.ocrRecognizing') }}
            </div>
            <textarea v-else class="ocr-text" readonly :value="ocrResult" :placeholder="$t('screenshot.ocrNoText')" />
          </aside>
        </template>
        <div v-else class="preview-empty">
          <Camera :size="28" />
          <p>{{ $t('screenshot.clickToPreview') }}</p>
          <p class="hint">
            {{ $t('screenshot.arrowKeyHint') }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './Screenshot.css';
</style>
