<!-- @author ixxxxoooo -->
<!-- OCR 文字识别插件 — 截图/粘贴/选图一键提取文字，支持文字块高亮 -->
<script setup lang="ts">
import type { Ref } from 'vue';
import type { OcrBlock, OcrResult } from '@/types';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { Check, ClipboardPaste, Copy, FolderOpen, Languages, Loader2, Scan, ScanText, Trash2 } from 'lucide-vue-next';
import { computed, inject, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const route = useRoute();
const initialCommand = inject<Ref<string>>('initialCommand');

// ─── 状态 ───

/** 当前识别的图片路径 */
const imagePath = ref('');
/** 图片预览 src（asset 协议） */
const imagePreviewSrc = ref('');
/** 图片原始尺寸 */
const imageWidth = ref(0);
const imageHeight = ref(0);
/** OCR 结果 */
const ocrResult = ref<OcrResult | null>(null);
/** 是否正在识别 */
const isRecognizing = ref(false);
/** 是否正在截图 */
const isCapturing = ref(false);
/** 已复制提示 */
const copiedHint = ref(false);
/** 错误信息 */
const errorMsg = ref('');
/** 识别耗时（毫秒） */
const recognizeTime = ref(0);
/** 悬停的文字块索引 */
const hoveredBlockIdx = ref(-1);
/** 选中的文字块索引列表（多选复制） */
const selectedBlocks = ref<Set<number>>(new Set());
/** 图片预览区域的 DOM 引用 */
const imageContainerRef = ref<HTMLDivElement | null>(null);
/** 图片元素的 DOM 引用 */
const imageRef = ref<HTMLImageElement | null>(null);
/** 图片渲染尺寸（用于计算文字块叠加位置） */
const renderedWidth = ref(0);
const renderedHeight = ref(0);
const offsetX = ref(0);
const offsetY = ref(0);

let copyTimer: ReturnType<typeof setTimeout> | null = null;

// ─── 计算属性 ───

/** 识别出的全部文本 */
const fullText = computed(() => ocrResult.value?.text || '');
/** 文字块列表 */
const blocks = computed(() => ocrResult.value?.blocks || []);
/** 选中文字块的合并文本 */
const selectedText = computed(() => {
  if (selectedBlocks.value.size === 0)
    return fullText.value;
  return Array.from(selectedBlocks.value)
    .sort((a, b) => a - b)
    .map(i => blocks.value[i]?.text || '')
    .join('\n');
});
/** 是否有图片可操作 */
const hasImage = computed(() => !!imagePath.value);
/** 是否有识别结果 */
const hasResult = computed(() => !!ocrResult.value && fullText.value.length > 0);

// ─── 截图识别 ───

async function captureAndRecognize() {
  isCapturing.value = true;
  errorMsg.value = '';
  try {
    // 隐藏 Launcher 窗口以便截图
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const win = getCurrentWebviewWindow();
    await win.hide();
    // 等待窗口隐藏完成
    const deadline = Date.now() + 500;
    while (Date.now() < deadline) {
      const visible = await win.isVisible().catch(() => false);
      if (!visible)
        break;
      await new Promise(r => setTimeout(r, 16));
    }
    // 区域截图
    const res = await invoke<{ path: string, width: number, height: number }>('capture_area');
    // 恢复窗口
    await win.show();
    await win.setFocus();
    // 设置图片并开始识别
    await setImageAndRecognize(res.path, res.width, res.height);
  }
  catch (e: any) {
    if (!String(e).includes('取消')) {
      errorMsg.value = String(e);
      logger.error('ocr', '截图识别失败', e);
    }
    // 恢复窗口
    try {
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      await getCurrentWebviewWindow().show();
    }
    catch (e) {
      logger.warn('ocr', '恢复窗口显示失败', e);
    }
  }
  finally {
    isCapturing.value = false;
  }
}

// ─── 剪贴板图片识别 ───

async function pasteAndRecognize() {
  errorMsg.value = '';
  try {
    // 通过 fasty API 读取剪贴板图片
    const base64 = await fasty.clipboard.readImage();
    if (!base64) {
      errorMsg.value = t('ocr.noClipboardImage');
      return;
    }
    // 将 base64 数据传给 OCR（后端支持 base64: 前缀）
    imagePath.value = `base64:${base64}`;
    imagePreviewSrc.value = `data:image/png;base64,${base64}`;
    // 尝试获取尺寸
    const img = new Image();
    img.onload = () => {
      imageWidth.value = img.naturalWidth;
      imageHeight.value = img.naturalHeight;
    };
    img.src = imagePreviewSrc.value;
    await doRecognize();
  }
  catch (e: any) {
    errorMsg.value = String(e);
    logger.error('ocr', '剪贴板识别失败', e);
  }
}

// ─── 选择文件识别 ───

async function pickFileAndRecognize() {
  errorMsg.value = '';
  try {
    const result = await fasty.showOpenDialog({
      title: t('ocr.selectImage'),
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'webp', 'tiff', 'gif'] }],
      multiple: false,
    });
    if (!result || result.length === 0)
      return;
    const filePath = result[0];
    // 获取图片尺寸（后端返回元组 [width, height]）
    const [w, h] = await invoke<[number, number]>('get_image_dimensions', { path: filePath });
    await setImageAndRecognize(filePath, w, h);
  }
  catch (e: any) {
    errorMsg.value = String(e);
    logger.error('ocr', '选择文件识别失败', e);
  }
}

// ─── 设置图片并执行识别 ───

async function setImageAndRecognize(path: string, width: number, height: number) {
  imagePath.value = path;
  imagePreviewSrc.value = convertFileSrc(path);
  imageWidth.value = width;
  imageHeight.value = height;
  await doRecognize();
}

// ─── 执行 OCR 识别 ───

async function doRecognize() {
  if (!imagePath.value)
    return;
  isRecognizing.value = true;
  ocrResult.value = null;
  errorMsg.value = '';
  selectedBlocks.value = new Set();
  hoveredBlockIdx.value = -1;
  recognizeTime.value = 0;

  const startTime = performance.now();
  try {
    const result = await fasty.ocr.recognize(imagePath.value, ['zh-Hans', 'en']);
    recognizeTime.value = Math.round(performance.now() - startTime);
    ocrResult.value = result;
    if (!result?.text) {
      errorMsg.value = t('ocr.noTextFound');
    }
    logger.info('ocr', `识别完成，${result?.blocks?.length || 0} 个文字块，耗时 ${recognizeTime.value}ms`);
  }
  catch (e: any) {
    recognizeTime.value = Math.round(performance.now() - startTime);
    errorMsg.value = String(e);
    logger.error('ocr', 'OCR 识别失败', e);
  }
  finally {
    isRecognizing.value = false;
    // 更新图片渲染尺寸
    await nextTick();
    updateImageLayout();
  }
}

// ─── 复制文本 ───

async function copyText(text?: string) {
  const content = text || selectedText.value;
  if (!content)
    return;
  try {
    await fasty.clipboard.write(content);
    copiedHint.value = true;
    if (copyTimer)
      clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copiedHint.value = false), 1500);
  }
  catch (e) {
    logger.error('ocr', '复制失败', e);
  }
}

// ─── 截图识别并复制（快捷模式） ───

async function captureRecognizeAndCopy() {
  await captureAndRecognize();
  if (hasResult.value) {
    await copyText(fullText.value);
  }
}

// ─── 翻译识别结果 ───

async function translateResult() {
  if (!fullText.value)
    return;
  try {
    // 通过事件通知 launcher 切换到翻译插件
    const { emitTo } = await import('@tauri-apps/api/event');
    await emitTo('launcher', 'super-panel-navigate', {
      pluginId: 'translator',
      query: { text: selectedText.value, from: 'ocr' },
    });
  }
  catch (e) {
    logger.error('ocr', '跳转翻译失败', e);
  }
}

// ─── 清除结果 ───

function clearResult() {
  imagePath.value = '';
  imagePreviewSrc.value = '';
  ocrResult.value = null;
  errorMsg.value = '';
  selectedBlocks.value = new Set();
  imageWidth.value = 0;
  imageHeight.value = 0;
}

// ─── 文字块交互 ───

function toggleBlockSelection(idx: number) {
  const s = new Set(selectedBlocks.value);
  if (s.has(idx))
    s.delete(idx);
  else s.add(idx);
  selectedBlocks.value = s;
}

function copyBlock(idx: number) {
  const block = blocks.value[idx];
  if (block)
    void copyText(block.text);
}

// ─── 图片叠加层尺寸计算 ───

function updateImageLayout() {
  const img = imageRef.value;
  const container = imageContainerRef.value;
  if (!img || !container)
    return;
  renderedWidth.value = img.clientWidth;
  renderedHeight.value = img.clientHeight;
  // 计算图片在容器中的偏移（居中对齐）
  offsetX.value = (container.clientWidth - img.clientWidth) / 2;
  offsetY.value = (container.clientHeight - img.clientHeight) / 2;
}

/** 计算文字块在预览区域中的 CSS 定位 */
function blockStyle(block: OcrBlock) {
  if (!imageWidth.value || !imageHeight.value)
    return {};
  const scaleX = renderedWidth.value / imageWidth.value;
  const scaleY = renderedHeight.value / imageHeight.value;
  return {
    left: `${offsetX.value + block.x * scaleX}px`,
    top: `${offsetY.value + block.y * scaleY}px`,
    width: `${block.width * scaleX}px`,
    height: `${block.height * scaleY}px`,
  };
}

// ─── 生命周期 ───

let resizeObserver: ResizeObserver | null = null;

onMounted(async () => {
  // 监听容器尺寸变化，更新叠加层
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => updateImageLayout());
    if (imageContainerRef.value)
      resizeObserver.observe(imageContainerRef.value);
  }

  // 处理快捷启动命令
  const cmd = initialCommand?.value;
  if (cmd === 'screenshot-ocr') {
    await captureAndRecognize();
  }
  else if (cmd === 'screenshot-ocr-copy') {
    await captureRecognizeAndCopy();
  }
  else if (route.query.matchType === 'img') {
    // 优先读取缓存的图片 Base64 数据
    const cached = sessionStorage.getItem('fasty_pasted_image');
    if (cached) {
      sessionStorage.removeItem('fasty_pasted_image');
      const dataUrl = cached.startsWith('data:') ? cached : `data:image/png;base64,${cached}`;
      const rawBase64 = cached.startsWith('data:') ? cached.split(',')[1] : cached;
      imagePath.value = `base64:${rawBase64}`;
      imagePreviewSrc.value = dataUrl;
      const img = new Image();
      img.onload = () => {
        imageWidth.value = img.naturalWidth;
        imageHeight.value = img.naturalHeight;
      };
      img.src = dataUrl;
      await doRecognize();
    }
    else {
      await pasteAndRecognize();
    }
  }
});

onUnmounted(() => {
  resizeObserver?.disconnect();
  if (copyTimer)
    clearTimeout(copyTimer);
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
      <button v-if="hasImage" class="tool-btn-icon" :title="$t('ocr.clear')" @click="clearResult">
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
            :key="idx"
            class="ocr-block-overlay" :class="[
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
            @dblclick.stop="copyBlock(idx)"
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
            <button class="action-btn" :title="$t('common.copy')" @click="copyText()">
              <Check v-if="copiedHint" :size="12" class="copied-icon" />
              <Copy v-else :size="12" />
              <span>{{ copiedHint ? $t('ocr.copied') : $t('common.copy') }}</span>
            </button>
            <button class="action-btn" :title="$t('ocr.translate')" @click="translateResult">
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
.ocr-plugin {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

/* ─── 顶部操作栏 ─── */
.toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.tool-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.12s;
  white-space: nowrap;
}
.tool-btn:hover:not(:disabled) {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 6%, var(--color-bg-primary));
  color: var(--color-accent);
}
.tool-btn.primary {
  border-color: var(--color-accent);
  color: var(--color-accent);
  font-weight: 600;
}
.tool-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.toolbar-spacer {
  flex: 1;
}
.tool-btn-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  transition: all 0.12s;
}
.tool-btn-icon:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-error);
}

/* ─── 主体区域 ─── */
.main-body {
  flex: 1;
  display: flex;
  min-height: 0;
  overflow: hidden;
}

/* ─── 左侧预览 ─── */
.preview-panel {
  flex: 1;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: var(--color-bg-tertiary);
  border-right: 1px solid var(--color-border-light);
  min-width: 0;
}
.preview-img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: 4px;
  user-select: none;
}

/* 文字块叠加层 */
.ocr-block-overlay {
  position: absolute;
  border: 1.5px solid transparent;
  border-radius: 2px;
  cursor: pointer;
  transition: all 0.1s;
  box-sizing: border-box;
}
.ocr-block-overlay:hover,
.ocr-block-overlay.hovered {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 15%, transparent);
}
.ocr-block-overlay.selected {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 25%, transparent);
}

/* 识别中遮罩 */
.recognizing-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: color-mix(in srgb, var(--color-bg-primary) 70%, transparent);
  backdrop-filter: blur(4px);
  color: var(--color-accent);
  font-size: 13px;
  font-weight: 500;
}

/* 空状态 */
.preview-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--color-text-tertiary);
  padding: 20px;
  text-align: center;
}
.empty-icon {
  opacity: 0.3;
}
.empty-title {
  font-size: 14px;
  font-weight: 500;
  margin: 0;
}
.empty-hint {
  font-size: 11px;
  margin: 0;
  opacity: 0.7;
}

/* ─── 右侧结果面板 ─── */
.result-panel {
  width: 280px;
  min-width: 220px;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-primary);
  overflow: hidden;
}
.result-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.result-title-row {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--color-text-secondary);
}
.result-title {
  font-size: 12px;
  font-weight: 600;
}
.result-time {
  font-size: 10px;
  color: var(--color-text-tertiary);
  background: var(--color-bg-tertiary);
  padding: 1px 5px;
  border-radius: var(--radius-sm);
}
.result-actions {
  display: flex;
  gap: 4px;
}
.action-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: 10px;
  cursor: pointer;
  transition: all 0.12s;
}
.action-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.copied-icon {
  color: var(--color-success);
}

/* 结果文本区域 */
.result-text {
  flex: 1;
  padding: 10px;
  border: none;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 13px;
  line-height: 1.6;
  resize: none;
  outline: none;
  overflow-y: auto;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif;
}
.result-text::selection {
  background: color-mix(in srgb, var(--color-accent) 30%, transparent);
}

.result-loading,
.result-error,
.result-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--color-text-tertiary);
  font-size: 12px;
  padding: 20px;
}
.result-error {
  color: var(--color-error);
  font-size: 11px;
  word-break: break-all;
}

/* 底部统计 */
.result-footer {
  display: flex;
  gap: 10px;
  padding: 5px 10px;
  border-top: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.stat {
  font-size: 10px;
  color: var(--color-text-tertiary);
}
.stat.highlight {
  color: var(--color-accent);
  font-weight: 500;
}

/* ─── 底部状态栏 ─── */
.status-bar {
  display: flex;
  align-items: center;
  padding: 4px 12px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
}
.status-hint {
  font-size: 10px;
  color: var(--color-text-tertiary);
}

/* ─── 动画 ─── */
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
