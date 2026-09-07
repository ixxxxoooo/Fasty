<!-- @author ixxxxoooo -->
<!-- 钉住浮窗 — 只显示图片，悬停显示关闭按钮，原生拖拽，滚轮缩放 -->
<script setup lang="ts">
import type { OcrBlock } from '@/types';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Check, Copy, Edit3, ScanText, X } from 'lucide-vue-next';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const route = useRoute();
const content = ref('');
const contentType = ref('text');
const hovered = ref(false);
const pinImgRef = ref<HTMLImageElement | null>(null);
/** 图片原始像素尺寸（用于 OCR 高亮百分比定位） */
const imgNatural = ref({ w: 0, h: 0 });

/** OCR 识别进行中（用文字状态提示，不用转圈） */
const isOcrBusy = ref(false);
/** 识别结果浮层是否显示 */
const showOcrPanel = ref(false);
/** 识别出的全部文本 */
const ocrText = ref('');
/** 识别出的文字块（含像素坐标，用于图上高亮） */
const ocrBlocks = ref<OcrBlock[]>([]);
/** 当前高亮选中的文字块索引列表（支持多选） */
const ocrSelected = ref<number[]>([]);
/** 复制反馈 */
const ocrCopied = ref(false);
let ocrCopiedTimer: ReturnType<typeof setTimeout> | null = null;

const isImage = computed(() => {
  if (contentType.value === 'image')
    return true;
  const c = content.value.trim();
  return c.startsWith('data:image/') || /^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg|bmp|ico)(\?.*)?$/i.test(c);
});

/** 图片展示地址：落盘路径走 asset 协议 */
const imageSrc = computed(() => {
  const c = content.value.trim();
  if (c.startsWith('data:image/') || c.startsWith('http'))
    return c;
  if (c.startsWith('/'))
    return convertFileSrc(c);
  return c;
});

const isFile = computed(() => {
  if (contentType.value === 'image')
    return false;
  if (contentType.value === 'file')
    return true;
  const c = content.value.trim();
  return c.startsWith('/') && !c.includes('\n') && c.length < 500;
});

/** 是否可「重新编辑」：仅支持本地可落盘的图片（data URL 或本地路径），http 在线图不支持 */
const canReEdit = computed(() => {
  const c = content.value.trim();
  return c.startsWith('data:image/') || c.startsWith('/');
});

async function closePin() {
  try {
    await getCurrentWebviewWindow().destroy();
  }
  catch {
    window.close();
  }
}

/** 读取图片原始像素尺寸（供 OCR 高亮百分比定位） */
function readImageSize() {
  const el = pinImgRef.value;
  if (el)
    imgNatural.value = { w: el.naturalWidth || 1, h: el.naturalHeight || 1 };
}

// ═══════════ 重新编辑（返回截图编辑器） ═══════════

/** 重新编辑进行中 */
const isReEditBusy = ref(false);

/**
 * 回到截图编辑器重新编辑当前钉住图片
 * data URL → 先写入系统临时目录生成 PNG → 用截图编辑器打开；本地路径直接打开
 */
async function reEditImage() {
  if (!canReEdit.value || isReEditBusy.value)
    return;
  isReEditBusy.value = true;
  try {
    const c = content.value.trim();
    let filePath: string;
    if (c.startsWith('data:image/')) {
      const tempDir = await invoke<string>('get_path', { name: 'temp' });
      filePath = `${tempDir.replace(/\/$/, '')}/fasty-pin-${Date.now()}.png`;
      await invoke('save_base64_image', { data: c, path: filePath });
    }
    else {
      filePath = c;
    }
    await invoke('open_screenshot_editor', {
      path: filePath,
      width: imgNatural.value.w,
      height: imgNatural.value.h,
    });
    // 打开编辑器后关闭当前钉住浮窗（进入编辑态，原图不再悬停）
    await closePin();
  }
  catch (e) {
    logger.error('pin', '重新编辑图片失败', e);
  }
  finally {
    isReEditBusy.value = false;
  }
}

// ═══════════ OCR 文字识别 ═══════════

/** 构造 OCR 输入：base64 data URL → base64: 前缀；落盘路径原样传 */
function ocrInput(): string {
  const c = content.value.trim();
  if (c.startsWith('data:image/')) {
    return `base64:${c.slice(c.indexOf(',') + 1)}`;
  }
  if (c.startsWith('/'))
    return c;
  return c;
}

/** 对当前钉住的图片执行 OCR 文字识别 */
async function runOcr() {
  if (isOcrBusy.value || !isImage.value)
    return;
  isOcrBusy.value = true;
  showOcrPanel.value = true;
  ocrText.value = '';
  ocrBlocks.value = [];
  ocrSelected.value = [];
  try {
    const result = await fasty.ocr.recognize(ocrInput(), ['zh-Hans', 'en']);
    ocrText.value = result?.text || '';
    ocrBlocks.value = result?.blocks ?? [];
    if (!ocrText.value)
      logger.info('pin', 'OCR 未识别到文字');
  }
  catch (e) {
    ocrText.value = String(e);
    logger.error('pin', 'OCR 识别失败', e);
  }
  finally {
    isOcrBusy.value = false;
  }
}

/** 复制指定 OCR 文本到剪贴板 */
async function copyOcrText(text: string) {
  if (!text)
    return;
  try {
    await fasty.clipboard.write(text);
    ocrCopied.value = true;
    if (ocrCopiedTimer)
      clearTimeout(ocrCopiedTimer);
    ocrCopiedTimer = setTimeout(() => (ocrCopied.value = false), 1500);
  }
  catch (e) {
    logger.error('pin', '复制 OCR 文本失败', e);
  }
}

/**
 * 选中/取消选中 OCR 文字块并复制选中文本
 * 无修饰键：单选；Shift/Cmd/Ctrl：多选（再次点击取消该块）
 * @param i 文字块索引
 * @param event 鼠标事件（用于读取修饰键）
 */
function toggleOcrSelect(i: number, event?: MouseEvent) {
  const multi = event?.shiftKey || event?.metaKey || event?.ctrlKey || false;
  if (multi) {
    ocrSelected.value = ocrSelected.value.includes(i)
      ? ocrSelected.value.filter(x => x !== i)
      : [...ocrSelected.value, i];
  }
  else {
    ocrSelected.value = [i];
  }
  copySelectedOcr();
}

/** 复制所有选中文字块的文本（按块顺序拼接） */
function copySelectedOcr() {
  const text = ocrSelected.value
    .map(idx => ocrBlocks.value[idx]?.text)
    .filter(Boolean)
    .join('\n');
  if (text)
    void copyOcrText(text);
}

// ═══════════ 滚轮缩放 — 等比缩放窗口大小 ═══════════

let baseW = 0;
let baseH = 0;
let currentScale = 1;

async function onWheel(e: WheelEvent) {
  e.preventDefault();
  const delta = e.deltaY > 0 ? -0.05 : 0.05;
  currentScale = Math.max(0.2, Math.min(5, currentScale + delta));
  const newW = Math.round(baseW * currentScale);
  const newH = Math.round(baseH * currentScale);
  try {
    const { LogicalSize } = await import('@tauri-apps/api/dpi');
    await getCurrentWebviewWindow().setSize(new LogicalSize(Math.max(60, newW), Math.max(40, newH)));
  }
  catch (e) {
    logger.warn('pin', '调整钉住窗口大小失败', e);
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

onMounted(async () => {
  const rawData = route.query.data;
  const rawType = route.query.type;
  const rawContent = route.query.content;
  const rawW = route.query.w;
  const rawH = route.query.h;

  if (typeof rawW === 'string' && parseInt(rawW))
    baseW = parseInt(rawW);
  if (typeof rawH === 'string' && parseInt(rawH))
    baseH = parseInt(rawH);

  if (typeof rawData === 'string' && rawData) {
    try {
      const parsed = JSON.parse(rawData) as { content: string, type: string };
      content.value = parsed.content || '';
      contentType.value = parsed.type || 'text';
    }
    catch {
      content.value = '';
    }
  }
  else if (typeof rawContent === 'string' && rawContent) {
    content.value = decodeURIComponent(rawContent);
    contentType.value = typeof rawType === 'string' ? rawType : 'text';
  }

  if (!baseW || !baseH) {
    try {
      const win = getCurrentWebviewWindow();
      const size = await win.outerSize();
      const sf = await win.scaleFactor();
      baseW = size.width / sf;
      baseH = size.height / sf;
    }
    catch {
      baseW = window.innerWidth;
      baseH = window.innerHeight;
    }
  }

  // 键盘监听：提取为具名函数，确保 onUnmounted 时正确移除
  const handlePinKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'w')) {
      e.preventDefault();
      void closePin();
    }
  };
  document.addEventListener('keydown', handlePinKeydown);

  // 组件卸载时清理所有资源
  onUnmounted(() => {
    document.removeEventListener('keydown', handlePinKeydown);
    if (ocrCopiedTimer)
      clearTimeout(ocrCopiedTimer);
  });
});
</script>

<template>
  <!--
    使用 data-tauri-drag-region 实现原生拖拽，避免 JS 异步 setPosition 导致的"躲鼠标"问题
    按钮通过 -webkit-app-region: no-drag 排除拖拽区域
  -->
  <div
    class="pin-root" :class="[{ 'is-image': isImage }]"
    data-tauri-drag-region
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
    @wheel.prevent="onWheel"
  >
    <!-- 图片模式 -->
    <template v-if="isImage">
      <img
        ref="pinImgRef"
        :src="imageSrc"
        class="pin-img"
        draggable="false"
        data-tauri-drag-region
        @load="readImageSize"
      >
      <!-- OCR 文字块高亮：点击复制该块/选中块文本（Shift/Cmd 多选） -->
      <div v-if="ocrBlocks.length && showOcrPanel" class="pin-ocr-overlay" :class="{ dimmed: isOcrBusy }">
        <div
          v-for="(block, i) in ocrBlocks"
          :key="i"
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
        <div style="flex: 1" data-tauri-drag-region />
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
.pin-root {
  width: 100%;
  height: 100vh;
  overflow: hidden;
  position: relative;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.88);
  -webkit-backdrop-filter: blur(24px);
  backdrop-filter: blur(24px);
  user-select: none;
}

.pin-root.is-image {
  background: transparent;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  border-radius: 4px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
}

.pin-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
  border-radius: 4px;
}

/* 悬停操作层 — 按钮排除拖拽区域 */
.hover-actions {
  position: absolute;
  top: 4px;
  right: 4px;
  display: flex;
  gap: 4px;
  z-index: 10;
}
.ha-btn {
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.45);
  color: rgba(255, 255, 255, 0.9);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  -webkit-app-region: no-drag;
}
.close-ha:hover {
  background: rgba(255, 59, 48, 0.85);
  color: #fff;
}
.ocr-ha:hover {
  background: rgba(0, 122, 255, 0.9);
  color: #fff;
}
.edit-ha:hover {
  background: rgba(52, 199, 89, 0.9);
  color: #fff;
}

/* OCR 文字块高亮 */
.pin-ocr-overlay {
  position: absolute;
  inset: 0;
  z-index: 9;
  pointer-events: none;
}
.pin-ocr-overlay.dimmed {
  opacity: 0.4;
}
.pin-ocr-block {
  position: absolute;
  box-sizing: border-box;
  border: 1.5px solid rgba(0, 122, 255, 0.9);
  background: rgba(0, 122, 255, 0.12);
  border-radius: 3px;
  pointer-events: auto;
  cursor: pointer;
  transition: background 0.12s;
}
.pin-ocr-block:hover {
  background: rgba(0, 122, 255, 0.28);
}
.pin-ocr-block.active {
  background: rgba(0, 122, 255, 0.38);
}

/* OCR 结果浮层 */
.pin-ocr-panel {
  position: absolute;
  left: 8px;
  right: 8px;
  bottom: 8px;
  z-index: 11;
  display: flex;
  flex-direction: column;
  max-height: 45%;
  border-radius: 10px;
  overflow: hidden;
  background: rgba(28, 28, 30, 0.88);
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.25);
  border: 1px solid rgba(255, 255, 255, 0.1);
}
.ocr-p-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
}
.ocr-p-title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.85);
  flex: 1;
}
.ocr-p-actions {
  display: flex;
  gap: 4px;
}
.ocr-p-btn {
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 5px;
  background: rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.9);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.ocr-p-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.22);
}
.ocr-p-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.ocr-p-btn .ok {
  color: #34c759;
}
.ocr-p-status {
  padding: 8px 10px;
  font-size: 10px;
  color: rgba(255, 255, 255, 0.6);
}
.ocr-p-text {
  flex: 1;
  min-height: 0;
  padding: 8px 10px;
  border: none;
  resize: none;
  outline: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.92);
  font-family: 'SF Mono', Menlo, monospace;
  font-size: 11px;
  line-height: 1.5;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.15s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* 文本模式 */
.pin-bar {
  height: 22px;
  display: flex;
  align-items: center;
  padding: 0 4px;
  flex-shrink: 0;
}
.bar-btn {
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.06);
  color: rgba(0, 0, 0, 0.4);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  -webkit-app-region: no-drag;
}
.bar-btn:hover {
  background: rgba(255, 59, 48, 0.8);
  color: #fff;
}
.pin-body {
  flex: 1;
  overflow: auto;
  padding: 0 8px 8px;
}
.pin-file {
  font-family: 'SF Mono', Menlo, monospace;
  font-size: 12px;
  color: rgba(0, 0, 0, 0.7);
  word-break: break-all;
  padding: 6px;
}
.pin-text {
  font-family: 'SF Mono', Menlo, monospace;
  font-size: 12px;
  line-height: 1.5;
  color: rgba(0, 0, 0, 0.85);
  white-space: pre-wrap;
  word-break: break-all;
  margin: 0;
  padding: 4px;
}

@media (prefers-color-scheme: dark) {
  .pin-root:not(.is-image) {
    background: rgba(40, 40, 45, 0.88);
  }
  .pin-root.is-image {
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  }
  .bar-btn {
    background: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.5);
  }
  .pin-file {
    color: rgba(255, 255, 255, 0.8);
  }
  .pin-text {
    color: rgba(255, 255, 255, 0.9);
  }
}
</style>
