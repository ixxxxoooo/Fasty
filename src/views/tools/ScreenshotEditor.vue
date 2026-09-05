<!-- @author ygw -->
<!-- 独立截图编辑器窗口 — Snipaste 风格：可拖拽、编辑标注、高亮、步骤标注、钉到桌面 -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { useRoute } from 'vue-router';
import { getCurrentWebviewWindow, WebviewWindow } from '@tauri-apps/api/webviewWindow';
import {
  Copy, Check, Download, Pin, X,
  Square, Circle, Minus, ArrowRight, PenTool,
  Type, Grid3x3, Highlighter,
  Undo2, Redo2, Eraser,
  ZoomIn, ZoomOut,
} from 'lucide-vue-next';
import { logger } from '@/utils/logger';

// ═══════════ 类型 ═══════════

type Tool = 'select' | 'rect' | 'circle' | 'arrow' | 'line' | 'text' | 'pen' | 'mosaic' | 'highlight' | 'step';

interface DrawShape {
  type: Tool;
  x: number; y: number;
  x2?: number; y2?: number;
  color: string;
  lineWidth: number;
  text?: string;
  points?: { x: number; y: number }[];
  fontSize?: number;
  stepNumber?: number;
}

// ═══════════ 状态 ═══════════

const route = useRoute();
const canvasRef = ref<HTMLCanvasElement | null>(null);
const editImage = ref<HTMLImageElement | null>(null);
const editFilePath = ref('');
const currentTool = ref<Tool>('select');
const currentColor = ref('#ff3b30');
const currentLineWidth = ref(3);
const currentFontSize = ref(16);
const shapes = ref<DrawShape[]>([]);
const undoStack = ref<DrawShape[][]>([]);
const redoStack = ref<DrawShape[][]>([]);
const isDrawing = ref(false);
const currentShape = ref<DrawShape | null>(null);
const canvasWidth = ref(600);
const canvasHeight = ref(400);
const canvasScale = ref(1);
const zoomLevel = ref(1);
const dpr = ref(window.devicePixelRatio || 2);
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;
const textInputRef = ref<HTMLInputElement | null>(null);
const textInputVisible = ref(false);
const textInputX = ref(0);
const textInputY = ref(0);
const textInputValue = ref('');
const isSaving = ref(false);
const stepCounter = ref(0);
/** 原始图片宽高（不含缩放） */
const imgNatW = ref(0);
const imgNatH = ref(0);

const colors = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#007aff', '#5856d6', '#af52de', '#000000', '#ffffff'];
const zoomPercent = computed(() => Math.round(zoomLevel.value * 100));

const tools: { key: Tool; icon: any; label: string }[] = [
  { key: 'rect', icon: Square, label: '矩形' },
  { key: 'circle', icon: Circle, label: '椭圆' },
  { key: 'arrow', icon: ArrowRight, label: '箭头' },
  { key: 'line', icon: Minus, label: '直线' },
  { key: 'pen', icon: PenTool, label: '画笔' },
  { key: 'text', icon: Type, label: '文字' },
  { key: 'highlight', icon: Highlighter, label: '高亮标注' },
  { key: 'mosaic', icon: Grid3x3, label: '马赛克' },
  { key: 'step', icon: null, label: '步骤标注' },
];

// ═══════════ 窗口关闭与钉住 ═══════════

async function closeEditor() {
  try {
    const win = getCurrentWebviewWindow();
    await win.close();
  } catch {
    window.close();
  }
}

/** 原地钉住 — 将编辑器窗口变为 always-on-top，大小不变 */
async function pinInPlace() {
  try {
    const win = getCurrentWebviewWindow();
    await win.setAlwaysOnTop(true);
    copiedField.value = 'pin';
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
  } catch (e) {
    logger.error('screenshot-editor', '钉住失败', e);
  }
}

// ═══════════ 编辑器加载 ═══════════

async function openEditor(filePath: string) {
  editFilePath.value = filePath;
  const dataUrl = await invoke<string>('read_image_as_base64', { path: filePath });
  dpr.value = window.devicePixelRatio || 2;

  const img = new Image();
  img.onload = () => {
    editImage.value = img;
    imgNatW.value = img.width;
    imgNatH.value = img.height;
    recalcCanvas();
    shapes.value = [];
    undoStack.value = [];
    redoStack.value = [];
    stepCounter.value = 0;
    nextTick(() => redrawCanvas());
  };
  img.src = dataUrl;
}

/** 根据窗口大小和原始图片大小，按比例适配画布 */
function recalcCanvas() {
  if (!editImage.value) return;
  const containerW = window.innerWidth - 20;
  const containerH = window.innerHeight - 80;
  const fitScale = Math.min(containerW / imgNatW.value, containerH / imgNatH.value, 1);
  zoomLevel.value = fitScale;
  canvasScale.value = fitScale;
  canvasWidth.value = Math.floor(imgNatW.value * fitScale);
  canvasHeight.value = Math.floor(imgNatH.value * fitScale);
}

// ═══════════ 窗口 resize 时保持图片比例 ═══════════

function onWindowResize() {
  recalcCanvas();
  nextTick(() => redrawCanvas());
}

// ═══════════ 缩放 ═══════════

function setZoom(level: number) {
  if (!editImage.value) return;
  zoomLevel.value = Math.max(0.1, Math.min(5, level));
  canvasScale.value = zoomLevel.value;
  canvasWidth.value = Math.floor(imgNatW.value * zoomLevel.value);
  canvasHeight.value = Math.floor(imgNatH.value * zoomLevel.value);
  nextTick(() => redrawCanvas());
}

function onCanvasWheel(e: WheelEvent) {
  e.preventDefault();
  const delta = e.deltaY > 0 ? -0.1 : 0.1;
  setZoom(zoomLevel.value + delta);
}

// ═══════════ 画布绘制 ═══════════

function redrawCanvas() {
  const canvas = canvasRef.value;
  if (!canvas || !editImage.value) return;

  const ratio = dpr.value;
  canvas.width = canvasWidth.value * ratio;
  canvas.height = canvasHeight.value * ratio;
  canvas.style.width = canvasWidth.value + 'px';
  canvas.style.height = canvasHeight.value + 'px';

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(ratio, ratio);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, canvasWidth.value, canvasHeight.value);
  ctx.drawImage(editImage.value, 0, 0, canvasWidth.value, canvasHeight.value);

  for (const shape of shapes.value) {
    drawShapeOnCanvas(ctx, shape);
  }
  if (currentShape.value) {
    drawShapeOnCanvas(ctx, currentShape.value);
  }
}

function drawShapeOnCanvas(ctx: CanvasRenderingContext2D, shape: DrawShape) {
  ctx.save();
  ctx.strokeStyle = shape.color;
  ctx.fillStyle = shape.color;
  ctx.lineWidth = shape.lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (shape.type) {
    case 'rect':
      ctx.strokeRect(shape.x, shape.y, (shape.x2 ?? shape.x) - shape.x, (shape.y2 ?? shape.y) - shape.y);
      break;
    case 'circle': {
      const rx = Math.abs(((shape.x2 ?? shape.x) - shape.x) / 2);
      const ry = Math.abs(((shape.y2 ?? shape.y) - shape.y) / 2);
      const cx = (shape.x + (shape.x2 ?? shape.x)) / 2;
      const cy = (shape.y + (shape.y2 ?? shape.y)) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'arrow': {
      const x1 = shape.x, y1 = shape.y;
      const x2 = shape.x2 ?? x1, y2 = shape.y2 ?? y1;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(10, shape.lineWidth * 4);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
      break;
    }
    case 'line':
      ctx.beginPath();
      ctx.moveTo(shape.x, shape.y);
      ctx.lineTo(shape.x2 ?? shape.x, shape.y2 ?? shape.y);
      ctx.stroke();
      break;
    case 'pen':
      if (shape.points && shape.points.length > 1) {
        ctx.beginPath();
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        for (let i = 1; i < shape.points.length; i++) {
          ctx.lineTo(shape.points[i].x, shape.points[i].y);
        }
        ctx.stroke();
      }
      break;
    case 'text':
      if (shape.text) {
        ctx.font = `${shape.fontSize ?? 16}px -apple-system, system-ui, sans-serif`;
        ctx.fillText(shape.text, shape.x, shape.y);
      }
      break;
    case 'highlight': {
      // 半透明高亮矩形
      ctx.globalAlpha = 0.35;
      const hx = Math.min(shape.x, shape.x2 ?? shape.x);
      const hy = Math.min(shape.y, shape.y2 ?? shape.y);
      const hw = Math.abs((shape.x2 ?? shape.x) - shape.x);
      const hh = Math.abs((shape.y2 ?? shape.y) - shape.y);
      ctx.fillRect(hx, hy, hw, hh);
      ctx.globalAlpha = 1;
      break;
    }
    case 'step': {
      const radius = Math.max(12, shape.lineWidth * 4);
      ctx.beginPath();
      ctx.arc(shape.x, shape.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${radius}px -apple-system, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(shape.stepNumber ?? 1), shape.x, shape.y);
      break;
    }
    case 'mosaic': {
      if (!editImage.value) break;
      const blockSize = Math.max(8, shape.lineWidth * 3);
      const x1m = Math.min(shape.x, shape.x2 ?? shape.x);
      const y1m = Math.min(shape.y, shape.y2 ?? shape.y);
      const x2m = Math.max(shape.x, shape.x2 ?? shape.x);
      const y2m = Math.max(shape.y, shape.y2 ?? shape.y);
      const tmpCanvas = document.createElement('canvas');
      tmpCanvas.width = editImage.value.width;
      tmpCanvas.height = editImage.value.height;
      const tmpCtx = tmpCanvas.getContext('2d')!;
      tmpCtx.drawImage(editImage.value, 0, 0);
      const sx = x1m / canvasScale.value;
      const sy = y1m / canvasScale.value;
      const sw = (x2m - x1m) / canvasScale.value;
      const sh = (y2m - y1m) / canvasScale.value;
      for (let by = sy; by < sy + sh; by += blockSize) {
        for (let bx = sx; bx < sx + sw; bx += blockSize) {
          const pixel = tmpCtx.getImageData(Math.floor(bx), Math.floor(by), 1, 1).data;
          ctx.fillStyle = `rgb(${pixel[0]},${pixel[1]},${pixel[2]})`;
          const drawX = bx * canvasScale.value;
          const drawY = by * canvasScale.value;
          const drawW = Math.min(blockSize * canvasScale.value, x2m - drawX);
          const drawH = Math.min(blockSize * canvasScale.value, y2m - drawY);
          ctx.fillRect(drawX, drawY, drawW, drawH);
        }
      }
      break;
    }
  }
  ctx.restore();
}

// ═══════════ 鼠标事件 ═══════════

function getCanvasPos(e: MouseEvent) {
  const rect = canvasRef.value!.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function onMouseDown(e: MouseEvent) {
  if (currentTool.value === 'select') return;
  if (currentTool.value === 'text') {
    const pos = getCanvasPos(e);
    textInputX.value = pos.x;
    textInputY.value = pos.y;
    textInputVisible.value = true;
    textInputValue.value = '';
    nextTick(() => textInputRef.value?.focus());
    return;
  }
  if (currentTool.value === 'step') {
    const pos = getCanvasPos(e);
    stepCounter.value++;
    pushUndo();
    shapes.value.push({
      type: 'step', x: pos.x, y: pos.y,
      color: currentColor.value, lineWidth: currentLineWidth.value,
      stepNumber: stepCounter.value,
    });
    redrawCanvas();
    return;
  }
  isDrawing.value = true;
  const pos = getCanvasPos(e);

  if (currentTool.value === 'pen') {
    currentShape.value = {
      type: 'pen', x: pos.x, y: pos.y,
      color: currentColor.value, lineWidth: currentLineWidth.value,
      points: [{ x: pos.x, y: pos.y }],
    };
  } else {
    currentShape.value = {
      type: currentTool.value, x: pos.x, y: pos.y,
      x2: pos.x, y2: pos.y,
      color: currentColor.value, lineWidth: currentLineWidth.value,
      fontSize: currentFontSize.value,
    };
  }
}

function onMouseMove(e: MouseEvent) {
  if (!isDrawing.value || !currentShape.value) return;
  const pos = getCanvasPos(e);
  if (currentTool.value === 'pen') {
    currentShape.value.points?.push({ x: pos.x, y: pos.y });
  } else {
    currentShape.value.x2 = pos.x;
    currentShape.value.y2 = pos.y;
  }
  redrawCanvas();
}

function onMouseUp() {
  if (!isDrawing.value || !currentShape.value) return;
  isDrawing.value = false;
  pushUndo();
  shapes.value.push(currentShape.value);
  currentShape.value = null;
  redrawCanvas();
}

function confirmText() {
  if (!textInputValue.value.trim()) { textInputVisible.value = false; return; }
  pushUndo();
  shapes.value.push({
    type: 'text', x: textInputX.value, y: textInputY.value + currentFontSize.value,
    color: currentColor.value, lineWidth: currentLineWidth.value,
    text: textInputValue.value, fontSize: currentFontSize.value,
  });
  textInputVisible.value = false;
  textInputValue.value = '';
  redrawCanvas();
}

// ═══════════ 撤销/重做 ═══════════

function pushUndo() {
  undoStack.value.push([...shapes.value]);
  redoStack.value = [];
}

function undo() {
  if (undoStack.value.length === 0) return;
  redoStack.value.push([...shapes.value]);
  shapes.value = undoStack.value.pop()!;
  stepCounter.value = shapes.value.filter(s => s.type === 'step').length;
  redrawCanvas();
}

function redo() {
  if (redoStack.value.length === 0) return;
  undoStack.value.push([...shapes.value]);
  shapes.value = redoStack.value.pop()!;
  stepCounter.value = shapes.value.filter(s => s.type === 'step').length;
  redrawCanvas();
}

function clearAnnotations() {
  if (shapes.value.length === 0) return;
  pushUndo();
  shapes.value = [];
  stepCounter.value = 0;
  redrawCanvas();
}

// ═══════════ 导出 ═══════════

function getCanvasDataUrl(): string {
  if (!editImage.value) return '';
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = editImage.value.width;
  tmpCanvas.height = editImage.value.height;
  const ctx = tmpCanvas.getContext('2d')!;
  ctx.drawImage(editImage.value, 0, 0);
  const scale = 1 / canvasScale.value;
  for (const shape of shapes.value) {
    const scaled: DrawShape = { ...shape };
    scaled.x *= scale; scaled.y *= scale;
    if (scaled.x2 !== undefined) scaled.x2 *= scale;
    if (scaled.y2 !== undefined) scaled.y2 *= scale;
    scaled.lineWidth *= scale;
    if (scaled.fontSize) scaled.fontSize *= scale;
    if (scaled.points) scaled.points = scaled.points.map(p => ({ x: p.x * scale, y: p.y * scale }));
    drawShapeOnCanvas(ctx, scaled);
  }
  return tmpCanvas.toDataURL('image/png');
}

async function copyToClipboard() {
  try {
    const dataUrl = getCanvasDataUrl();
    await invoke('copy_image_to_clipboard', { data: dataUrl });
    showCopied('copy');
  } catch (e) {
    logger.error('screenshot-editor', '复制到剪贴板失败', e);
  }
}

async function saveFile() {
  isSaving.value = true;
  try {
    const dataUrl = getCanvasDataUrl();
    const result = await invoke<string | null>('show_save_dialog', {
      options: { title: '保存截图', defaultPath: editFilePath.value },
    });
    if (result) {
      await invoke('save_base64_image', { data: dataUrl, path: result });
      showCopied('save');
    }
  } catch (e) {
    logger.error('screenshot-editor', '保存失败', e);
  } finally {
    isSaving.value = false;
  }
}

function showCopied(field: string) {
  copiedField.value = field;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

// ═══════════ 键盘快捷键 ═══════════

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (textInputVisible.value) {
      textInputVisible.value = false;
      return;
    }
    void closeEditor();
  }
  // Cmd+W 关闭
  if ((e.metaKey || e.ctrlKey) && e.key === 'w') {
    e.preventDefault();
    void closeEditor();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'c') {
    void copyToClipboard();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault();
    void saveFile();
  }
}

// ═══════════ 生命周期 ═══════════

onMounted(async () => {
  document.addEventListener('keydown', handleKeydown);
  window.addEventListener('resize', onWindowResize);

  const fileParam = route.query.file;
  if (typeof fileParam === 'string' && fileParam) {
    const decoded = decodeURIComponent(fileParam);
    await openEditor(decoded);
  }
});

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown);
  window.removeEventListener('resize', onWindowResize);
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<template>
  <div class="screenshot-editor">
    <!-- 拖拽标题栏 + 右上角钉住和关闭 -->
    <div class="editor-titlebar" data-tauri-drag-region>
      <span class="titlebar-text" data-tauri-drag-region>截图编辑器</span>
      <div class="titlebar-spacer" data-tauri-drag-region />
      <button class="titlebar-btn pin-btn" :class="{ pinned: copiedField === 'pin' }" @click="pinInPlace" title="钉住窗口">
        <Check v-if="copiedField === 'pin'" :size="11" />
        <Pin v-else :size="11" />
      </button>
      <button class="titlebar-btn close-btn" @click="closeEditor" title="关闭 (ESC / ⌘W)">
        <X :size="11" />
      </button>
    </div>

    <!-- 工具栏（绘图工具 + 颜色 + 线宽 + 撤销重做 + 操作按钮） -->
    <div class="editor-toolbar">
      <!-- 绘图工具 -->
      <button
        v-for="tool in tools" :key="tool.key"
        :class="['tb-btn', { active: currentTool === tool.key }]"
        @click="currentTool = tool.key"
        :title="tool.label"
      >
        <component v-if="tool.icon" :is="tool.icon" :size="14" />
        <!-- 步骤标注使用 SVG 圆圈+数字 -->
        <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10" />
          <text x="12" y="16" text-anchor="middle" font-size="12" font-weight="bold" fill="currentColor" stroke="none">1</text>
        </svg>
      </button>

      <div class="tb-sep" />

      <!-- 颜色选择 -->
      <div class="color-picker">
        <button
          v-for="c in colors" :key="c"
          :class="['color-dot', { active: currentColor === c }]"
          :style="{ background: c }"
          @click="currentColor = c"
        />
      </div>

      <div class="tb-sep" />

      <select v-model.number="currentLineWidth" class="line-select">
        <option :value="1">1px</option>
        <option :value="2">2px</option>
        <option :value="3">3px</option>
        <option :value="5">5px</option>
        <option :value="8">8px</option>
      </select>

      <div class="tb-sep" />

      <!-- 撤销/重做/清除 -->
      <button class="tb-btn" @click="undo" :disabled="undoStack.length === 0" title="撤销 ⌘Z"><Undo2 :size="14" /></button>
      <button class="tb-btn" @click="redo" :disabled="redoStack.length === 0" title="重做 ⌘⇧Z"><Redo2 :size="14" /></button>
      <button class="tb-btn" @click="clearAnnotations" :disabled="shapes.length === 0" title="清除标注"><Eraser :size="14" /></button>

      <div class="tb-spacer" />

      <!-- 缩放控制 -->
      <button class="tb-btn sm" @click="setZoom(zoomLevel - 0.1)" :disabled="zoomLevel <= 0.1" title="缩小"><ZoomOut :size="13" /></button>
      <span class="zoom-label">{{ zoomPercent }}%</span>
      <button class="tb-btn sm" @click="setZoom(zoomLevel + 0.1)" :disabled="zoomLevel >= 5" title="放大"><ZoomIn :size="13" /></button>
      <button class="tb-btn sm" @click="setZoom(1)" title="原始尺寸">1:1</button>

      <div class="tb-sep" />

      <!-- 操作按钮（原来在底部，移到工具栏右侧） -->
      <button class="tb-btn action" @click="copyToClipboard" title="复制 ⌘C">
        <Check v-if="copiedField === 'copy'" :size="14" class="copied" />
        <Copy v-else :size="14" />
      </button>
      <button class="tb-btn action" @click="saveFile" :disabled="isSaving" title="保存 ⌘S">
        <Check v-if="copiedField === 'save'" :size="14" class="copied" />
        <Download v-else :size="14" />
      </button>
    </div>

    <!-- 画布区域 -->
    <div class="editor-canvas-wrap" @wheel="onCanvasWheel">
      <canvas
        ref="canvasRef"
        class="editor-canvas"
        :class="{ crosshair: currentTool !== 'select' }"
        @mousedown="onMouseDown"
        @mousemove="onMouseMove"
        @mouseup="onMouseUp"
        @mouseleave="onMouseUp"
      />
      <input
        v-if="textInputVisible"
        ref="textInputRef"
        v-model="textInputValue"
        class="text-input-overlay"
        :style="{ left: textInputX + 'px', top: (textInputY - 10) + 'px', color: currentColor, fontSize: currentFontSize + 'px' }"
        @keydown.enter="confirmText"
        @keydown.escape="textInputVisible = false"
        @blur="confirmText"
        placeholder="输入文字..."
      />
    </div>
  </div>
</template>

<style scoped>
.screenshot-editor {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
  background: var(--color-bg-primary, #fff);
  border-radius: 10px;
}

/* 标题栏 — 可拖拽 */
.editor-titlebar {
  height: 30px;
  display: flex;
  align-items: center;
  padding: 0 6px 0 12px;
  background: var(--color-bg-secondary, #f5f5f5);
  border-bottom: 1px solid var(--color-border-light, #e0e0e0);
  flex-shrink: 0;
  -webkit-app-region: drag;
  user-select: none;
}
.titlebar-text {
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-tertiary, #999);
  pointer-events: none;
}
.titlebar-spacer { flex: 1; }
.titlebar-btn {
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--color-text-tertiary, #999);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  -webkit-app-region: no-drag;
  margin-left: 4px;
}
.titlebar-btn:hover { background: rgba(0,0,0,0.08); }
.pin-btn:hover { color: var(--color-accent, #007aff); }
.pin-btn.pinned { color: var(--color-success, #34c759); }
.close-btn:hover { background: rgba(255,59,48,0.8); color: #fff; }

/* 工具栏 — 所有功能按钮在一行 */
.editor-toolbar {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 8px;
  border-bottom: 1px solid var(--color-border-light, #e0e0e0);
  background: var(--color-bg-secondary, #f5f5f5);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.tb-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px 5px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary, #666);
  border-radius: 4px;
  cursor: pointer;
  font-size: 10px;
  font-weight: 600;
}
.tb-btn:hover:not(:disabled) { background: var(--color-bg-tertiary, #eee); color: var(--color-text-primary, #333); }
.tb-btn.active { background: var(--color-accent, #007aff); color: #fff; }
.tb-btn:disabled { opacity: 0.3; cursor: not-allowed; }
.tb-btn.sm { padding: 3px 4px; }
.tb-btn.action {
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-border-light, #e0e0e0);
  border-radius: 6px;
  background: var(--color-bg-primary, #fff);
}
.tb-btn.action:hover:not(:disabled) { border-color: var(--color-accent, #007aff); color: var(--color-accent, #007aff); }
.tb-sep { width: 1px; height: 18px; background: var(--color-border-light, #e0e0e0); margin: 0 2px; flex-shrink: 0; }
.tb-spacer { flex: 1; }
.color-picker { display: flex; gap: 2px; align-items: center; }
.color-dot { width: 13px; height: 13px; border: 1.5px solid transparent; border-radius: 50%; cursor: pointer; transition: transform 0.1s; }
.color-dot.active { border-color: var(--color-text-primary, #333); transform: scale(1.2); }
.color-dot:hover { transform: scale(1.15); }
.line-select { padding: 2px 4px; border: 1px solid var(--color-border, #ddd); border-radius: 4px; font-size: 10px; color: var(--color-text-primary, #333); background: var(--color-bg-primary, #fff); cursor: pointer; outline: none; }
.zoom-label { font-size: 10px; color: var(--color-text-tertiary, #999); min-width: 32px; text-align: center; user-select: none; }
.copied { color: var(--color-success, #34c759); }

/* 画布 */
.editor-canvas-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-bg-tertiary, #f0f0f0);
  overflow: auto;
  position: relative;
  padding: 8px;
  min-height: 0;
}
.editor-canvas {
  border: 1px solid var(--color-border-light, #e0e0e0);
  border-radius: 3px;
  background: #fff;
  box-shadow: 0 1px 8px rgba(0,0,0,0.06);
}
.editor-canvas.crosshair { cursor: crosshair; }
.text-input-overlay {
  position: absolute;
  border: 1px dashed var(--color-accent, #007aff);
  background: transparent;
  outline: none;
  font-family: -apple-system, system-ui, sans-serif;
  min-width: 60px;
  padding: 2px 4px;
}
</style>
