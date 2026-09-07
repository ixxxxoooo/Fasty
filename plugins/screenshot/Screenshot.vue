<!-- @author ixxxxoooo -->
<!-- 截图工具首页 — 快捷截图 + 历史列表(键盘导航) + 预览 + 编辑/钉住 -->
<script setup lang="ts">
import type { Ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import {
  AppWindow,
  Camera,
  ImageIcon,
  Loader2,
  Monitor,
  Pencil,
  Pin,
  Scan,
  ScanText,
  Settings,
  Trash2,
} from 'lucide-vue-next';
import { inject, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const initialCommand = inject<Ref<string>>('initialCommand');

interface ScreenshotRecord {
  id: string
  path: string
  thumbnail: string
  width: number
  height: number
  created_at: string
}
const history = ref<ScreenshotRecord[]>([]);
const isCapturing = ref(false);
const showSettings = ref(false);
const historyDays = ref(30);
const previewRecord = ref<ScreenshotRecord | null>(null);
const previewDataUrl = ref('');
const isLoadingPreview = ref(false);
/** 当前键盘选中的历史索引 */
const selectedIdx = ref(-1);
const historyListRef = ref<HTMLDivElement | null>(null);

interface CaptureResult {
  path: string
  width: number
  height: number
}

// ═══════════ 截图操作 ═══════════

async function doCapture(mode: 'area' | 'fullscreen' | 'window') {
  isCapturing.value = true;
  try {
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const win = getCurrentWebviewWindow();
    await win.hide();
    // 等待窗口真正不可见（最多 500ms），避免固定延迟竞态
    const deadline = Date.now() + 500;
    while (Date.now() < deadline) {
      const visible = await win.isVisible().catch(() => false);
      if (!visible)
        break;
      await new Promise(r => setTimeout(r, 16));
    }

    const cmd = mode === 'area' ? 'capture_area' : mode === 'fullscreen' ? 'capture_fullscreen' : 'capture_window';
    const res = await invoke<CaptureResult>(cmd);
    await openEditorWindow(res.path, res.width, res.height);
  }
  catch (e: any) {
    if (!String(e).includes('取消'))
      logger.error('screenshot', `${mode}截图失败`, e);
    try {
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      await getCurrentWebviewWindow().show();
    }
    catch (e) {
      logger.warn('screenshot', '恢复窗口显示失败', e);
    }
  }
  finally {
    isCapturing.value = false;
  }
}

/** 打开编辑器窗口 — 统一走 Rust 权威路径 */
async function openEditorWindow(filePath: string, imgWidth?: number, imgHeight?: number) {
  try {
    await invoke('open_screenshot_editor', {
      path: filePath,
      width: imgWidth ?? 0,
      height: imgHeight ?? 0,
    });
  }
  catch (e) {
    logger.error('screenshot', '创建编辑器窗口失败', e);
  }
}

// ═══════════ 历史 ═══════════

async function loadHistory() {
  try {
    history.value = await invoke<ScreenshotRecord[]>('get_screenshot_history', { limit: 50 });
  }
  catch (e) {
    logger.error('screenshot', '加载历史记录失败', e);
  }
}

async function deleteRecord(id: string, e: Event) {
  e.stopPropagation();
  try {
    await invoke('delete_screenshot', { id });
    history.value = history.value.filter(r => r.id !== id);
    if (previewRecord.value?.id === id) {
      previewRecord.value = null;
      previewDataUrl.value = '';
    }
    if (selectedIdx.value >= history.value.length)
      selectedIdx.value = history.value.length - 1;
  }
  catch (e) {
    logger.error('screenshot', '删除记录失败', e);
  }
}

async function showPreview(record: ScreenshotRecord) {
  previewRecord.value = record;
  isLoadingPreview.value = true;
  try {
    previewDataUrl.value = await invoke<string>('read_image_as_base64', { path: record.path });
  }
  catch {
    previewDataUrl.value = `data:image/png;base64,${record.thumbnail}`;
  }
  finally {
    isLoadingPreview.value = false;
  }
}

/** 选中某项历史并预览 */
function selectAndPreview(idx: number) {
  if (idx < 0 || idx >= history.value.length)
    return;
  selectedIdx.value = idx;
  void showPreview(history.value[idx]);
  scrollToSelected();
}

/** 确保选中项在可视区域内 */
function scrollToSelected() {
  nextTick(() => {
    const list = historyListRef.value;
    if (!list)
      return;
    const item = list.children[selectedIdx.value] as HTMLElement | undefined;
    item?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

function openInEditor(record: ScreenshotRecord) {
  void openEditorWindow(record.path, record.width, record.height);
}

/** 钉住历史中的截图到桌面 */
async function pinRecord(record: ScreenshotRecord) {
  try {
    const dataUrl = await invoke<string>('read_image_as_base64', { path: record.path });
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const dpr = window.devicePixelRatio || 2;
    const sw = window.screen.availWidth || window.screen.width;
    const sh = window.screen.availHeight || window.screen.height;
    const baseW = record.width / dpr;
    const baseH = record.height / dpr;
    const maxW = sw * 0.5;
    const maxH = sh * 0.5;
    const ratio = Math.min(maxW / baseW, maxH / baseH, 1);
    const finalW = Math.round(baseW * ratio);
    const finalH = Math.round(baseH * ratio);

    const pinId = `pin-${Date.now()}`;
    const encoded = encodeURIComponent(dataUrl);
    new WebviewWindow(pinId, {
      url: `/#/pin?type=image&content=${encoded}&w=${finalW}&h=${finalH}`,
      width: finalW,
      height: finalH,
      x: Math.round((sw - finalW) / 2),
      y: Math.round((sh - finalH) / 2),
      decorations: false,
      transparent: true,
      alwaysOnTop: true,
      shadow: true,
      resizable: true,
      skipTaskbar: true,
    });
  }
  catch (e) {
    logger.error('screenshot', '钉住失败', e);
  }
}

// ═══════════ OCR 文字识别 ═══════════

const ocrResult = ref('');
const isOcrLoading = ref(false);
const showOcrPanel = ref(false);

/** 对当前预览截图执行 OCR 文字识别 */
async function ocrFromPreview(record: ScreenshotRecord) {
  isOcrLoading.value = true;
  showOcrPanel.value = true;
  ocrResult.value = '';
  try {
    const result = await fasty.ocr.recognize(record.path, ['zh-Hans', 'en']);
    ocrResult.value = result?.text || t('screenshot.ocrNoText') || '未识别到文字';
  }
  catch (e) {
    ocrResult.value = String(e);
    logger.error('screenshot', 'OCR 识别失败', e);
  }
  finally {
    isOcrLoading.value = false;
  }
}

/** 复制 OCR 结果到剪贴板 */
async function copyOcrResult() {
  if (!ocrResult.value)
    return;
  try {
    await fasty.clipboard.write(ocrResult.value);
  }
  catch (e) {
    logger.error('screenshot', '复制 OCR 结果失败', e);
  }
}

// ═══════════ 图片处理 ═══════════

/** 图片格式转换 — 另存为指定格式 */
async function convertScreenshot(record: ScreenshotRecord, format: string) {
  try {
    const ext = format.toLowerCase();
    const outPath = record.path.replace(/\.[^.]+$/, `.${ext}`);
    await fasty.image.convert(record.path, outPath);
    logger.info('screenshot', `格式转换完成: ${outPath}`);
    await loadHistory();
  }
  catch (e) {
    logger.error('screenshot', '格式转换失败', e);
  }
}

// ═══════════ 键盘导航 ═══════════

function onKeyDown(e: KeyboardEvent) {
  if (!history.value.length)
    return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    const next = selectedIdx.value < history.value.length - 1 ? selectedIdx.value + 1 : 0;
    selectAndPreview(next);
  }
  else if (e.key === 'ArrowUp') {
    e.preventDefault();
    const prev = selectedIdx.value > 0 ? selectedIdx.value - 1 : history.value.length - 1;
    selectAndPreview(prev);
  }
  else if (e.key === 'Enter' && previewRecord.value) {
    openInEditor(previewRecord.value);
  }
  else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (previewRecord.value) {
      const fakeEvent = { stopPropagation: () => {} } as Event;
      void deleteRecord(previewRecord.value.id, fakeEvent);
    }
  }
}

// ═══════════ 设置 ═══════════

async function loadSettings() {
  try {
    const val = await invoke<string | null>('db_get', { pluginId: 'screenshot', key: 'history_days' });
    if (val)
      historyDays.value = parseInt(val) || 30;
  }
  catch (e) {
    logger.warn('screenshot', '加载历史保留天数设置失败', e);
  }
}
async function saveHistoryDays() {
  try {
    await invoke('db_put', { pluginId: 'screenshot', key: 'history_days', value: String(historyDays.value) });
  }
  catch (e) {
    logger.warn('screenshot', '保存历史保留天数设置失败', e);
  }
}
async function clearHistory() {
  for (const r of history.value) {
    try {
      await invoke('delete_screenshot', { id: r.id });
    }
    catch (e) {
      logger.warn('screenshot', '删除截图记录失败', e);
    }
  }
  history.value = [];
  previewRecord.value = null;
  selectedIdx.value = -1;
}

onMounted(async () => {
  document.addEventListener('keydown', onKeyDown);
  await loadSettings();
  await loadHistory();
  /* 自动选中第一条 */
  if (history.value.length)
    selectAndPreview(0);
  const cmd = initialCommand?.value;
  if (cmd === 'area')
    await doCapture('area');
  else if (cmd === 'fullscreen')
    await doCapture('fullscreen');
  else if (cmd === 'window')
    await doCapture('window');
});

onUnmounted(() => {
  document.removeEventListener('keydown', onKeyDown);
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
            class="h-item" :class="[{ active: selectedIdx === idx }]"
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
          <!-- OCR 结果面板 -->
          <div v-if="showOcrPanel" class="ocr-panel">
            <div class="ocr-header">
              <span class="ocr-title">{{ $t('screenshot.ocrResult') }}</span>
              <button class="ocr-copy" :disabled="!ocrResult || isOcrLoading" @click="copyOcrResult">
                {{ $t('common.copy') }}
              </button>
              <button class="ocr-close" @click="showOcrPanel = false">
                ✕
              </button>
            </div>
            <div v-if="isOcrLoading" class="ocr-loading">
              {{ $t('screenshot.ocrRecognizing') }}
            </div>
            <textarea v-else class="ocr-text" readonly :value="ocrResult" />
          </div>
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
.screenshot-plugin {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

/* 截图按钮行 */
.capture-row {
  display: flex;
  gap: 6px;
  padding: 10px 12px 6px;
  flex-shrink: 0;
}
.cap-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  transition: all 0.12s;
}
.cap-btn:hover {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 6%, var(--color-bg-primary));
}
.cap-btn.primary {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.cap-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.capturing-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 4px;
  font-size: 11px;
  color: var(--color-text-tertiary);
}

/* 主体 */
.body {
  flex: 1;
  display: flex;
  gap: 1px;
  overflow: hidden;
  min-height: 0;
  background: var(--color-border-light);
}

/* 历史列表 */
.history-col {
  width: 200px;
  min-width: 160px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-primary);
  overflow: hidden;
}
.history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-bottom: 1px solid var(--color-border-light);
}
.h-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-secondary);
}
.icon-btn {
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.icon-btn:hover {
  background: var(--color-bg-tertiary);
}

.settings-panel {
  padding: 6px 10px;
  background: var(--color-bg-tertiary);
  border-bottom: 1px solid var(--color-border-light);
}
.s-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 3px 0;
  font-size: 10px;
  color: var(--color-text-secondary);
}
.s-input {
  width: 50px;
  padding: 2px 4px;
  border: 1px solid var(--color-border);
  border-radius: 3px;
  font-size: 10px;
  text-align: center;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
}
.s-btn {
  padding: 2px 8px;
  border: 1px solid var(--color-border);
  border-radius: 3px;
  font-size: 10px;
  cursor: pointer;
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
}
.s-btn:hover {
  background: var(--color-error);
  color: #fff;
  border-color: var(--color-error);
}

.history-list {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
  outline: none;
}
.h-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  cursor: pointer;
  border-bottom: 1px solid var(--color-border-light);
  transition: background 0.1s;
  position: relative;
}
.h-item:hover {
  background: var(--color-bg-tertiary);
}
.h-item.active {
  background: color-mix(in srgb, var(--color-accent) 10%, var(--color-bg-primary));
}
.h-thumb {
  width: 48px;
  height: 36px;
  object-fit: cover;
  border-radius: 3px;
  border: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.h-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.h-size {
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-primary);
}
.h-time {
  font-size: 9px;
  color: var(--color-text-tertiary);
}
.h-del {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.1s;
}
.h-item:hover .h-del {
  opacity: 1;
}
.h-del:hover {
  background: var(--color-error);
  color: #fff;
}

.empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--color-text-tertiary);
  font-size: 11px;
}

/* 预览区域 */
.preview-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-primary);
  overflow: hidden;
}
.preview-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: auto;
  padding: 8px;
  background: var(--color-bg-tertiary);
  min-height: 0;
}
.preview-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: 4px;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.08);
}
.preview-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
}
.preview-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-top: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.preview-meta {
  font-size: 10px;
  color: var(--color-text-tertiary);
}
.action-btns {
  display: flex;
  gap: 4px;
}
.p-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all 0.12s;
}
.p-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

/* OCR 面板 */
.ocr-panel {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--color-border-light);
  max-height: 160px;
  flex-shrink: 0;
}
.ocr-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: var(--color-bg-secondary);
}
.ocr-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-secondary);
  flex: 1;
}
.ocr-copy {
  padding: 2px 8px;
  border: 1px solid var(--color-border);
  border-radius: 3px;
  font-size: 10px;
  cursor: pointer;
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
}
.ocr-copy:hover {
  background: var(--color-accent);
  color: #fff;
  border-color: var(--color-accent);
}
.ocr-close {
  width: 18px;
  height: 18px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  font-size: 11px;
}
.ocr-loading {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.ocr-text {
  flex: 1;
  padding: 6px 10px;
  border: none;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 11px;
  line-height: 1.5;
  resize: none;
  outline: none;
}

.preview-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--color-text-tertiary);
}
.preview-empty p {
  font-size: 11px;
  margin: 0;
}
.preview-empty .hint {
  font-size: 9px;
  opacity: 0.6;
}

.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
