<!-- @author ixxxxoooo -->
<!-- 独立截图编辑器 — 固定工具栏 + 标注绑定缩放 + 原位精准钉住 + 钉住后关闭 -->
<script setup lang="ts">
import type { OcrBlock } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow, WebviewWindow } from '@tauri-apps/api/webviewWindow';
import {
  ArrowRight,
  Check,
  Circle,
  Copy,
  Download,
  Eraser,
  Grid3x3,
  Highlighter,
  Minus,
  MousePointer,
  PenTool,
  Pin,
  Redo2,
  ScanText,
  Square,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-vue-next';
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

// ═══════════ 类型 ═══════════

type Tool = 'select' | 'rect' | 'circle' | 'arrow' | 'line' | 'text' | 'pen' | 'mosaic' | 'highlight' | 'step';

interface DrawShape {
  type: Tool
  /** 坐标基于原始图片像素坐标系 */
  x: number
  y: number
  x2?: number
  y2?: number
  color: string
  lineWidth: number
  text?: string
  points?: { x: number, y: number }[]
  fontSize?: number
  stepNumber?: number
}

// ═══════════ 状态 ═══════════

const { t } = useI18n();
const route = useRoute();
const canvasRef = ref<HTMLCanvasElement | null>(null);
const wrapRef = ref<HTMLDivElement | null>(null);
const editImage = ref<HTMLImageElement | null>(null);
const editFilePath = ref('');
const currentTool = ref<Tool>('select');
const currentColor = ref('#ff3b30');
const currentLineWidth = ref(3);
const currentFontSize = ref(16);

/** 画笔粗细下拉选项 */
const lineWidthOptions = [1, 2, 3, 5, 8].map(w => ({ value: w, label: `${w}px` }));
const shapes = ref<DrawShape[]>([]);
const undoStack = ref<DrawShape[][]>([]);
const redoStack = ref<DrawShape[][]>([]);
const isDrawing = ref(false);
const currentShape = ref<DrawShape | null>(null);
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

/** 原图像素尺寸（物理像素） */
const imgW = ref(0);
const imgH = ref(0);

/** 逻辑尺寸 (imgW / dpr) */
const baseW = computed(() => (imgW.value > 0 ? imgW.value / dpr.value : 0));
const baseH = computed(() => (imgH.value > 0 ? imgH.value / dpr.value : 0));

/**
 * 视图变换
 * scale: 用户手动缩放倍率（1 = 不额外缩放）
 * offsetX/offsetY: 平移偏移（像素）
 */
const view = reactive({ offsetX: 0, offsetY: 0, scale: 1 });

/**
 * 适配比例 — 将原图缩放到适合容器的比例
 * 重点：窗口 resize 时重新计算此值，但不重置 view.scale/offset
 * 这样标注不会错位，用户的缩放/平移状态保持不变
 */
const fitScale = ref(1);

const spaceDown = ref(false);
const isPanning = ref(false);
let panStartX = 0;
let panStartY = 0;
let panOriginX = 0;
let panOriginY = 0;

const colors = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#007aff', '#5856d6', '#af52de', '#000000', '#ffffff'];
const zoomPercent = computed(() => Math.round(view.scale * fitScale.value * 100));

/** canvas 显示尺寸（CSS 像素） */
const displayW = computed(() => Math.round(baseW.value * fitScale.value * view.scale));
const displayH = computed(() => Math.round(baseH.value * fitScale.value * view.scale));

const tools = computed(() => [
  { key: 'select' as Tool, icon: MousePointer, label: t('screenshotEditor.tools.select') },
  { key: 'rect' as Tool, icon: Square, label: t('screenshotEditor.tools.rect') },
  { key: 'circle' as Tool, icon: Circle, label: t('screenshotEditor.tools.ellipse') },
  { key: 'arrow' as Tool, icon: ArrowRight, label: t('screenshotEditor.tools.arrow') },
  { key: 'line' as Tool, icon: Minus, label: t('screenshotEditor.tools.line') },
  { key: 'pen' as Tool, icon: PenTool, label: t('screenshotEditor.tools.pen') },
  { key: 'text' as Tool, icon: Type, label: t('screenshotEditor.tools.text') },
  { key: 'highlight' as Tool, icon: Highlighter, label: t('screenshotEditor.tools.highlight') },
  { key: 'mosaic' as Tool, icon: Grid3x3, label: t('screenshotEditor.tools.mosaic') },
  { key: 'step' as Tool, icon: null, label: t('screenshotEditor.tools.step') },
]);

// ═══════════ 坐标转换 ═══════════

/** 屏幕坐标 → 原图像素坐标 */
function screenToImg(sx: number, sy: number): { x: number, y: number } {
  const canvas = canvasRef.value;
  if (!canvas || displayW.value <= 0 || displayH.value <= 0)
    return { x: 0, y: 0 };
  const rect = canvas.getBoundingClientRect();
  const cx = Math.max(0, Math.min(rect.width, sx - rect.left));
  const cy = Math.max(0, Math.min(rect.height, sy - rect.top));
  return {
    x: (cx / rect.width) * imgW.value,
    y: (cy / rect.height) * imgH.value,
  };
}

// ═══════════ 窗口关闭/钉住 ═══════════

async function closeEditor() {
  try {
    await getCurrentWebviewWindow().close();
  }
  catch {
    window.close();
  }
}

/**
 * 原位钉住 — 合并截图+标注为 PNG
 * 窗口大小 = 画布当前显示大小
 * 位置 = 画布在屏幕上的绝对位置
 * 钉住后自动关闭编辑器
 */
async function pinInPlace() {
  try {
    const canvas = canvasRef.value;
    if (!canvas)
      return;

    const dataUrl = getCanvasDataUrl();
    const canvasRect = canvas.getBoundingClientRect();
    const win = getCurrentWebviewWindow();
    const sf = await win.scaleFactor();
    const outerPos = await win.outerPosition();
    const winLogicalX = outerPos.x / sf;
    const winLogicalY = outerPos.y / sf;

    const pinX = winLogicalX + canvasRect.left;
    const pinY = winLogicalY + canvasRect.top;
    const pinW = canvasRect.width;
    const pinH = canvasRect.height;

    const pinId = `pin-${Date.now()}`;
    const encoded = encodeURIComponent(dataUrl);
    new WebviewWindow(pinId, {
      url: `/#/pin?type=image&content=${encoded}&w=${Math.round(pinW)}&h=${Math.round(pinH)}`,
      width: Math.round(pinW),
      height: Math.round(pinH),
      x: Math.round(pinX),
      y: Math.round(pinY),
      decorations: false,
      transparent: true,
      alwaysOnTop: true,
      shadow: true,
      resizable: true,
      skipTaskbar: true,
    });

    /* 钉住后关闭编辑器 */
    await new Promise(r => setTimeout(r, 200));
    await closeEditor();
  }
  catch (e) {
    logger.error('screenshot-editor', '钉住失败', e);
  }
}

// ═══════════ 窗口尺寸与编辑器加载 ═══════════

async function adjustWindowSize() {
  try {
    const { LogicalSize } = await import('@tauri-apps/api/dpi');
    const win = getCurrentWebviewWindow();
    const sf = await win.scaleFactor();
    dpr.value = sf || window.devicePixelRatio || 2;

    const bW = imgW.value / dpr.value;
    const bH = imgH.value / dpr.value;

    const MIN_W = 720;
    const MIN_H = 360;
    const CHROME_W = 24;
    const CHROME_H = 88;

    const sw = window.screen.availWidth || window.screen.width;
    const sh = window.screen.availHeight || window.screen.height;
    const MAX_W = Math.round(sw * 0.92);
    const MAX_H = Math.round(sh * 0.9);

    const targetW = Math.round(Math.min(MAX_W, Math.max(MIN_W, bW + CHROME_W)));
    const targetH = Math.round(Math.min(MAX_H, Math.max(MIN_H, bH + CHROME_H)));

    await win.setMinSize(new LogicalSize(MIN_W, MIN_H));

    const curSize = await win.innerSize();
    const curLogicalW = Math.round(curSize.width / sf);
    const curLogicalH = Math.round(curSize.height / sf);

    if (Math.abs(curLogicalW - targetW) > 10 || Math.abs(curLogicalH - targetH) > 10) {
      await win.setSize(new LogicalSize(targetW, targetH));
      await win.center();
    }
  }
  catch (e) {
    logger.warn('screenshot-editor', '设置窗口尺寸失败', e);
  }
}

async function openEditor(filePath: string) {
  editFilePath.value = filePath;
  try {
    const dataUrl = await invoke<string>('read_image_as_base64', { path: filePath });
    dpr.value = window.devicePixelRatio || 2;

    const img = new Image();
    img.onload = async () => {
      editImage.value = img;
      imgW.value = img.naturalWidth || img.width;
      imgH.value = img.naturalHeight || img.height;

      await adjustWindowSize();
      initFitScale();
      view.scale = 1;
      view.offsetX = 0;
      view.offsetY = 0;
      shapes.value = [];
      undoStack.value = [];
      redoStack.value = [];
      stepCounter.value = 0;
      showCopied('copy');
      nextTick(() => redrawCanvas());
    };
    img.onerror = () => {
      logger.error('screenshot-editor', '图片解码失败', filePath);
    };
    img.src = dataUrl;
  }
  catch (e) {
    logger.error('screenshot-editor', '加载截图失败', e);
  }
}

/** 计算初始/响应式适配比例 */
function initFitScale() {
  if (!wrapRef.value || !editImage.value || baseW.value <= 0 || baseH.value <= 0)
    return;
  const padding = 20;
  const cw = Math.max(10, wrapRef.value.clientWidth - padding);
  const ch = Math.max(10, wrapRef.value.clientHeight - padding);
  // 容器小于原图时等比自适应缩小 (< 1)；容器大于等于原图时保持原尺寸 (1)
  const scale = Math.min(cw / baseW.value, ch / baseH.value, 1);
  fitScale.value = Math.max(0.01, scale);
}

// ═══════════ 缩放 ═══════════

function setZoom(s: number) {
  view.scale = Math.max(0.1, Math.min(8, s));
  nextTick(() => redrawCanvas());
}

function resetZoom() {
  view.scale = 1;
  view.offsetX = 0;
  view.offsetY = 0;
  nextTick(() => redrawCanvas());
}

function onCanvasWheel(e: WheelEvent) {
  e.preventDefault();
  const delta = e.deltaY > 0 ? -0.08 : 0.08;
  setZoom(view.scale + delta);
}

/**
 * 窗口 resize 时：重新计算 fitScale，但保持 view.scale 和 view.offset 不变
 * 这样已绘制的标注不会错位
 */
function onWindowResize() {
  initFitScale();
  nextTick(() => redrawCanvas());
}

// ═══════════ 画布绘制 ═══════════

function redrawCanvas() {
  const canvas = canvasRef.value;
  if (!canvas || !editImage.value || displayW.value <= 0 || displayH.value <= 0)
    return;

  const w = displayW.value;
  const h = displayH.value;
  const ratio = dpr.value;

  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx)
    return;

  ctx.scale(ratio, ratio);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, w, h);

  ctx.drawImage(editImage.value, 0, 0, w, h);

  /**
   * 标注在原图物理坐标系下绘制
   * 用实际渲染尺寸 w/imgW 作为缩放比
   */
  const renderScaleX = w / imgW.value;
  const renderScaleY = h / imgH.value;
  ctx.save();
  ctx.scale(renderScaleX, renderScaleY);
  /**
   * compensate = 1 / renderScale，用来补偿 lineWidth、fontSize 等视觉属性
   * 使它们在屏幕上始终保持用户期望的像素粗细，不随图片缩放而变化
   */
  const compensate = 1 / Math.min(renderScaleX, renderScaleY);
  for (const shape of shapes.value) drawShape(ctx, shape, compensate);
  if (currentShape.value)
    drawShape(ctx, currentShape.value, compensate);
  ctx.restore();
}

/**
 * 绘制单个标注图形
 * @param compensate 补偿系数，用于 lineWidth/fontSize 等视觉属性不随缩放变化
 */
function drawShape(ctx: CanvasRenderingContext2D, shape: DrawShape, compensate: number = 1) {
  ctx.save();
  ctx.strokeStyle = shape.color;
  ctx.fillStyle = shape.color;
  /* lineWidth 乘以补偿系数，确保画面上始终显示为用户设置的粗细 */
  ctx.lineWidth = shape.lineWidth * compensate;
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
      const x1 = shape.x;
      const y1 = shape.y;
      const x2 = shape.x2 ?? x1;
      const y2 = shape.y2 ?? y1;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const hl = Math.max(10 * compensate, shape.lineWidth * compensate * 4);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - hl * Math.cos(angle - Math.PI / 6), y2 - hl * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - hl * Math.cos(angle + Math.PI / 6), y2 - hl * Math.sin(angle + Math.PI / 6));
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
        for (let i = 1; i < shape.points.length; i++) ctx.lineTo(shape.points[i].x, shape.points[i].y);
        ctx.stroke();
      }
      break;
    case 'text': {
      const fs = (shape.fontSize ?? 16) * compensate;
      if (shape.text) {
        ctx.font = `${fs}px -apple-system, system-ui, sans-serif`;
        ctx.fillText(shape.text, shape.x, shape.y);
      }
      break;
    }
    case 'highlight': {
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
      const r = Math.max(12 * compensate, shape.lineWidth * compensate * 4);
      ctx.beginPath();
      ctx.arc(shape.x, shape.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${r}px -apple-system, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(shape.stepNumber ?? 1), shape.x, shape.y);
      break;
    }
    case 'mosaic': {
      if (!editImage.value)
        break;
      const bs = Math.max(8, shape.lineWidth * 3);
      const x1 = Math.min(shape.x, shape.x2 ?? shape.x);
      const y1 = Math.min(shape.y, shape.y2 ?? shape.y);
      const x2 = Math.max(shape.x, shape.x2 ?? shape.x);
      const y2 = Math.max(shape.y, shape.y2 ?? shape.y);
      const tc = document.createElement('canvas');
      tc.width = editImage.value.width;
      tc.height = editImage.value.height;
      const tctx = tc.getContext('2d')!;
      tctx.drawImage(editImage.value, 0, 0);
      for (let by = y1; by < y2; by += bs) {
        for (let bx = x1; bx < x2; bx += bs) {
          const p = tctx.getImageData(Math.floor(bx), Math.floor(by), 1, 1).data;
          ctx.fillStyle = `rgb(${p[0]},${p[1]},${p[2]})`;
          ctx.fillRect(bx, by, Math.min(bs, x2 - bx), Math.min(bs, y2 - by));
        }
      }
      break;
    }
  }
  ctx.restore();
}

// ═══════════ 鼠标事件 ═══════════

function onMouseDown(e: MouseEvent) {
  if (spaceDown.value || e.button === 1) {
    isPanning.value = true;
    panStartX = e.clientX;
    panStartY = e.clientY;
    panOriginX = view.offsetX;
    panOriginY = view.offsetY;
    return;
  }
  if (currentTool.value === 'select')
    return;
  const pos = screenToImg(e.clientX, e.clientY);

  if (currentTool.value === 'text') {
    const canvas = canvasRef.value!;
    const rect = canvas.getBoundingClientRect();
    textInputX.value = e.clientX - rect.left;
    textInputY.value = e.clientY - rect.top;
    textInputVisible.value = true;
    textInputValue.value = '';
    nextTick(() => textInputRef.value?.focus());
    return;
  }
  if (currentTool.value === 'step') {
    stepCounter.value++;
    pushUndo();
    shapes.value.push({
      type: 'step',
      x: pos.x,
      y: pos.y,
      color: currentColor.value,
      lineWidth: currentLineWidth.value,
      stepNumber: stepCounter.value,
    });
    redrawCanvas();
    return;
  }
  isDrawing.value = true;
  if (currentTool.value === 'pen') {
    currentShape.value = {
      type: 'pen',
      x: pos.x,
      y: pos.y,
      color: currentColor.value,
      lineWidth: currentLineWidth.value,
      points: [{ x: pos.x, y: pos.y }],
    };
  }
  else {
    currentShape.value = {
      type: currentTool.value,
      x: pos.x,
      y: pos.y,
      x2: pos.x,
      y2: pos.y,
      color: currentColor.value,
      lineWidth: currentLineWidth.value,
      fontSize: currentFontSize.value,
    };
  }
}

function onMouseMove(e: MouseEvent) {
  if (isPanning.value) {
    view.offsetX = panOriginX + (e.clientX - panStartX);
    view.offsetY = panOriginY + (e.clientY - panStartY);
    return;
  }
  if (!isDrawing.value || !currentShape.value)
    return;
  const pos = screenToImg(e.clientX, e.clientY);
  if (currentTool.value === 'pen') {
    currentShape.value.points?.push({ x: pos.x, y: pos.y });
  }
  else {
    currentShape.value.x2 = pos.x;
    currentShape.value.y2 = pos.y;
  }
  redrawCanvas();
}

function onMouseUp() {
  if (isPanning.value) {
    isPanning.value = false;
    return;
  }
  if (!isDrawing.value || !currentShape.value)
    return;
  isDrawing.value = false;
  pushUndo();
  shapes.value.push(currentShape.value);
  currentShape.value = null;
  redrawCanvas();
}

function confirmText() {
  if (!textInputValue.value.trim()) {
    textInputVisible.value = false;
    return;
  }
  const canvas = canvasRef.value!;
  const rect = canvas.getBoundingClientRect();
  const pos = screenToImg(rect.left + textInputX.value, rect.top + textInputY.value + currentFontSize.value);
  pushUndo();
  shapes.value.push({
    type: 'text',
    x: pos.x,
    y: pos.y,
    color: currentColor.value,
    lineWidth: currentLineWidth.value,
    text: textInputValue.value,
    fontSize: currentFontSize.value,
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
  if (!undoStack.value.length)
    return;
  redoStack.value.push([...shapes.value]);
  shapes.value = undoStack.value.pop()!;
  stepCounter.value = shapes.value.filter(s => s.type === 'step').length;
  redrawCanvas();
}
function redo() {
  if (!redoStack.value.length)
    return;
  undoStack.value.push([...shapes.value]);
  shapes.value = redoStack.value.pop()!;
  stepCounter.value = shapes.value.filter(s => s.type === 'step').length;
  redrawCanvas();
}
function clearAll() {
  if (!shapes.value.length)
    return;
  pushUndo();
  shapes.value = [];
  stepCounter.value = 0;
  redrawCanvas();
}

// ═══════════ 导出 ═══════════

function getCanvasDataUrl(): string {
  if (!editImage.value)
    return '';
  const c = document.createElement('canvas');
  c.width = imgW.value;
  c.height = imgH.value;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(editImage.value, 0, 0);
  const exportCompensate = dpr.value;
  for (const s of shapes.value) drawShape(ctx, s, exportCompensate);
  return c.toDataURL('image/png');
}

async function copyToClipboard() {
  try {
    await invoke('copy_image_to_clipboard', { data: getCanvasDataUrl() });
    showCopied('copy');
  }
  catch (e) {
    logger.error('editor', '复制失败', e);
  }
}
async function saveFile() {
  isSaving.value = true;
  try {
    const r = await invoke<string | null>('show_save_dialog', {
      options: { title: t('screenshotEditor.saveDialogTitle'), defaultPath: editFilePath.value },
    });
    if (r) {
      await invoke('save_base64_image', { data: getCanvasDataUrl(), path: r });
      showCopied('save');
    }
  }
  catch (e) {
    logger.error('editor', '保存失败', e);
  }
  finally {
    isSaving.value = false;
  }
}

function showCopied(f: string) {
  copiedField.value = f;
  if (copyTimer)
    clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

// ═══════════ OCR 文字识别 ═══════════

/** OCR 识别进行中（用文字状态提示，不用转圈） */
const isOcrBusy = ref(false);
/** 识别结果面板是否展开 */
const ocrPanelOpen = ref(false);
/** 识别出的全部文本 */
const ocrText = ref('');
/** 识别出的文字块（含像素坐标，用于图上高亮） */
const ocrBlocks = ref<OcrBlock[]>([]);
/** 当前高亮选中的文字块索引列表（支持多选） */
const ocrSelected = ref<number[]>([]);

/** OCR 结果面板宽度（默认值 + 拖拽调整范围） */
const ocrPanelWidth = ref(280);
const OCR_PANEL_MIN_W = 200;
const OCR_PANEL_MAX_W = 520;
let ocrResizing = false;
let ocrResizeStartX = 0;
let ocrResizeStartW = 0;

/** 开始拖拽调整 OCR 面板宽度 */
function onOcrResizeStart(e: MouseEvent) {
  ocrResizing = true;
  ocrResizeStartX = e.clientX;
  ocrResizeStartW = ocrPanelWidth.value;
  document.addEventListener('mousemove', onOcrResizeMove);
  document.addEventListener('mouseup', onOcrResizeEnd);
  e.preventDefault();
}

/** 拖拽中更新面板宽度（把手在面板左侧，向右拖 = 面板变宽） */
function onOcrResizeMove(e: MouseEvent) {
  if (!ocrResizing)
    return;
  ocrPanelWidth.value = Math.min(
    OCR_PANEL_MAX_W,
    Math.max(OCR_PANEL_MIN_W, ocrResizeStartW + (ocrResizeStartX - e.clientX)),
  );
}

/** 结束拖拽 */
function onOcrResizeEnd() {
  ocrResizing = false;
  document.removeEventListener('mousemove', onOcrResizeMove);
  document.removeEventListener('mouseup', onOcrResizeEnd);
}

/** 对当前编辑图片执行 OCR 文字识别 */
async function runOcr() {
  if (isOcrBusy.value || !editFilePath.value)
    return;
  isOcrBusy.value = true;
  ocrPanelOpen.value = true;
  ocrText.value = '';
  ocrBlocks.value = [];
  ocrSelected.value = [];
  try {
    const result = await fasty.ocr.recognize(editFilePath.value, ['zh-Hans', 'en']);
    ocrText.value = result?.text || '';
    ocrBlocks.value = result?.blocks ?? [];
    if (!ocrText.value)
      logger.info('screenshot-editor', 'OCR 未识别到文字');
  }
  catch (e) {
    ocrText.value = String(e);
    logger.error('screenshot-editor', 'OCR 识别失败', e);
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
    showCopied('ocr');
  }
  catch (e) {
    logger.error('screenshot-editor', '复制 OCR 文本失败', e);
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

// ═══════════ 键盘 ═══════════

function onKeyDown(e: KeyboardEvent) {
  if (e.key === ' ') {
    spaceDown.value = true;
    e.preventDefault();
  }
  if (e.key === 'Escape') {
    if (textInputVisible.value) {
      textInputVisible.value = false;
    }
    else {
      void closeEditor();
    }
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'w') {
    e.preventDefault();
    void closeEditor();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
    e.preventDefault();
    e.shiftKey ? redo() : undo();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === 'c')
    void copyToClipboard();
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault();
    void saveFile();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === '0') {
    e.preventDefault();
    resetZoom();
  }
}
function onKeyUp(e: KeyboardEvent) {
  if (e.key === ' ')
    spaceDown.value = false;
}

// ═══════════ 生命周期 ═══════════

let resizeObserver: ResizeObserver | null = null;

onMounted(async () => {
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onWindowResize);

  if (wrapRef.value) {
    resizeObserver = new ResizeObserver(() => {
      initFitScale();
      nextTick(() => redrawCanvas());
    });
    resizeObserver.observe(wrapRef.value);
  }

  const f = route.query.file;
  if (typeof f === 'string' && f)
    await openEditor(decodeURIComponent(f));
});
onUnmounted(() => {
  document.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('resize', onWindowResize);
  if (resizeObserver)
    resizeObserver.disconnect();
  if (copyTimer)
    clearTimeout(copyTimer);
  onOcrResizeEnd();
});
</script>

<template>
  <div class="editor-root">
    <!-- 标题栏 -->
    <div class="titlebar" data-tauri-drag-region>
      <span class="title-text" data-tauri-drag-region>{{ $t('screenshotEditor.title') }}</span>
      <div style="flex: 1" data-tauri-drag-region />
      <button
        class="tb-btn pin-btn"
        :class="{ done: copiedField === 'pin' }"
        :title="$t('screenshotEditor.pinToDesktop')"
        @click="pinInPlace"
      >
        <Check v-if="copiedField === 'pin'" :size="11" /><Pin v-else :size="11" />
      </button>
      <button class="tb-btn close-btn" :title="$t('screenshotEditor.closeEsc')" @click="closeEditor">
        <X :size="11" />
      </button>
    </div>

    <!-- 固定工具栏 -->
    <div class="toolbar">
      <div class="tool-group">
        <button
          v-for="tool in tools"
          :key="tool.key"
          class="t-btn" :class="[{ active: currentTool === tool.key }]"
          :title="tool.label"
          @click="currentTool = tool.key"
        >
          <component :is="tool.icon" v-if="tool.icon" :size="13" />
          <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10" />
            <text
              x="12"
              y="16"
              text-anchor="middle"
              font-size="12"
              font-weight="bold"
              fill="currentColor"
              stroke="none"
            >
              1
            </text>
          </svg>
        </button>
      </div>

      <div class="sep" />

      <button class="t-btn" :disabled="!undoStack.length" :title="$t('screenshotEditor.undoShortcut')" @click="undo">
        <Undo2 :size="13" />
      </button>
      <button class="t-btn" :disabled="!redoStack.length" :title="$t('screenshotEditor.redoShortcut')" @click="redo">
        <Redo2 :size="13" />
      </button>
      <button
        class="t-btn"
        :disabled="!shapes.length"
        :title="$t('screenshotEditor.actions.clearAll')"
        @click="clearAll"
      >
        <Eraser :size="13" />
      </button>

      <div class="sep" />

      <div class="color-row">
        <button
          v-for="c in colors"
          :key="c"
          class="cdot" :class="[{ active: currentColor === c }]"
          :style="{ background: c }"
          @click="currentColor = c"
        />
      </div>

      <div class="sep" />

      <AppSelect
        v-model="currentLineWidth"
        :options="lineWidthOptions"
        size="sm"
        :title="$t('screenshotEditor.lineWidth')"
      />

      <div class="sep" />

      <button
        class="t-btn"
        :disabled="view.scale <= 0.1"
        :title="$t('screenshotEditor.zoomOut')"
        @click="setZoom(view.scale - 0.1)"
      >
        <ZoomOut :size="12" />
      </button>
      <span class="zoom-lbl" :title="$t('screenshotEditor.resetZoom')" @dblclick="resetZoom">{{ zoomPercent }}%</span>
      <button
        class="t-btn"
        :disabled="view.scale >= 8"
        :title="$t('screenshotEditor.zoomIn')"
        @click="setZoom(view.scale + 0.1)"
      >
        <ZoomIn :size="12" />
      </button>

      <div style="flex: 1" />

      <button class="t-btn act" :title="$t('screenshotEditor.copyHint')" @click="copyToClipboard">
        <Check v-if="copiedField === 'copy'" :size="13" class="ok" /><Copy v-else :size="13" />
      </button>
      <button class="t-btn act" :disabled="isSaving" :title="$t('screenshotEditor.saveHint')" @click="saveFile">
        <Check v-if="copiedField === 'save'" :size="13" class="ok" /><Download v-else :size="13" />
      </button>
      <button
        class="t-btn act"
        :title="$t('screenshotEditor.ocrRecognize')"
        :class="{ busy: isOcrBusy }"
        @click="runOcr"
      >
        <ScanText :size="13" />
      </button>
    </div>

    <!-- 画布区域 -->
    <div ref="wrapRef" class="canvas-wrap" :class="{ panning: spaceDown || isPanning }" @wheel="onCanvasWheel">
      <div
        class="canvas-stage"
        :style="{
          width: `${displayW}px`,
          height: `${displayH}px`,
          transform: `translate(${view.offsetX}px, ${view.offsetY}px)`,
        }"
      >
        <canvas
          ref="canvasRef"
          class="canvas"
          :class="{ crosshair: currentTool !== 'select' && !spaceDown }"
          @mousedown="onMouseDown"
          @mousemove="onMouseMove"
          @mouseup="onMouseUp"
          @mouseleave="onMouseUp"
        />
        <!-- OCR 文字块高亮：点击复制该块/选中块文本（Shift/Cmd 多选） -->
        <div v-if="ocrBlocks.length && ocrPanelOpen" class="ocr-overlay" :class="{ dimmed: isOcrBusy }">
          <div
            v-for="(block, i) in ocrBlocks"
            :key="i"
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
          @keydown.enter="confirmText"
          @keydown.escape="textInputVisible = false"
          @blur="confirmText"
        >
      </div>
    </div>

    <!-- OCR 结果面板（右侧弹出，左侧边缘可拖拽调宽） -->
    <div v-if="ocrPanelOpen" class="ocr-panel" :style="{ width: `${ocrPanelWidth}px` }">
      <div class="ocr-resizer" :title="$t('screenshotEditor.ocrResizeHint')" @mousedown="onOcrResizeStart" />
      <div class="ocr-header">
        <span class="ocr-title">
          <ScanText :size="11" />
          {{ $t('screenshotEditor.ocrResult') }}
        </span>
        <button class="ocr-copy" :disabled="!ocrText || isOcrBusy" @click="copyOcrText(ocrText)">
          <Check v-if="copiedField === 'ocr'" :size="11" class="ok" />{{ $t('common.copy') }}
        </button>
        <button class="ocr-close" :title="$t('common.close')" @click="ocrPanelOpen = false">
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
      <div v-if="ocrBlocks.length" class="ocr-hint">
        {{ $t('screenshotEditor.ocrClickHint') }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor-root {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
  background: var(--color-bg-primary, #fff);
  border-radius: 10px;
  position: relative;
}

/* ─── 标题栏 ─── */
.titlebar {
  height: 28px;
  display: flex;
  align-items: center;
  padding: 0 6px 0 12px;
  background: var(--color-bg-secondary, #f5f5f5);
  border-bottom: 1px solid var(--color-border-light, #e0e0e0);
  flex-shrink: 0;
  -webkit-app-region: drag;
  user-select: none;
}
.title-text {
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-tertiary, #999);
  pointer-events: none;
}
.tb-btn {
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
  margin-left: 3px;
}
.tb-btn:hover {
  background: rgba(0, 0, 0, 0.08);
}
.pin-btn:hover {
  color: var(--color-accent, #007aff);
}
.pin-btn.done {
  color: var(--color-success, #34c759);
}
.close-btn:hover {
  background: rgba(255, 59, 48, 0.8);
  color: #fff;
}

/* ─── 固定工具栏 ─── */
.toolbar {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 5px 10px;
  background: var(--color-bg-secondary, #f7f7f7);
  border-bottom: 1px solid var(--color-border-light, #e0e0e0);
  flex-shrink: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.toolbar::-webkit-scrollbar {
  display: none;
}
.tool-group {
  display: flex;
  gap: 1px;
  flex-shrink: 0;
}
.t-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary, #666);
  border-radius: 4px;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background 0.1s,
    color 0.1s;
}
.t-btn:hover:not(:disabled) {
  background: var(--color-bg-tertiary, #eee);
  color: var(--color-text-primary, #333);
}
.t-btn.active {
  background: var(--color-accent, #007aff);
  color: #fff;
}
.t-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}
.t-btn.act {
  width: 26px;
  height: 26px;
  border: 1px solid var(--color-border-light, #e0e0e0);
  border-radius: 5px;
  background: var(--color-bg-primary, #fff);
  margin-left: 2px;
}
.t-btn.act:hover:not(:disabled) {
  border-color: var(--color-accent, #007aff);
  color: var(--color-accent, #007aff);
}
.t-btn.act.busy {
  border-color: var(--color-accent, #007aff);
  color: var(--color-accent, #007aff);
  animation: ocr-pulse 1.2s ease-in-out infinite;
}
@keyframes ocr-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.45;
  }
}
.sep {
  width: 1px;
  height: 16px;
  background: var(--color-border-light, #e0e0e0);
  margin: 0 3px;
  flex-shrink: 0;
}
.color-row {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
}
.cdot {
  width: 12px;
  height: 12px;
  border: 1.5px solid transparent;
  border-radius: 50%;
  cursor: pointer;
  transition: transform 0.1s;
  flex-shrink: 0;
}
.cdot.active {
  border-color: var(--color-text-primary, #333);
  transform: scale(1.2);
}
.cdot:hover {
  transform: scale(1.15);
}
.lw-sel {
  padding: 2px 4px;
  border: 1px solid var(--color-border, #ddd);
  border-radius: 4px;
  font-size: 10px;
  background: var(--color-bg-primary, #fff);
  color: var(--color-text-primary, #333);
  cursor: pointer;
  outline: none;
  flex-shrink: 0;
}
.zoom-lbl {
  font-size: 10px;
  color: var(--color-text-tertiary, #999);
  min-width: 32px;
  text-align: center;
  user-select: none;
  cursor: pointer;
  flex-shrink: 0;
}
.zoom-lbl:hover {
  color: var(--color-accent, #007aff);
}
.ok {
  color: var(--color-success, #34c759);
}

/* ─── 画布区域 ─── */
.canvas-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: var(--color-bg-tertiary, #f0f0f0);
  position: relative;
  min-height: 0;
}
.canvas-wrap.panning {
  cursor: grab;
}
.canvas-wrap.panning:active {
  cursor: grabbing;
}
.canvas-stage {
  position: relative;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 1px 8px rgba(0, 0, 0, 0.08);
  border-radius: 2px;
  will-change: transform;
}
.canvas {
  border-radius: 2px;
  display: block;
}
.canvas.crosshair {
  cursor: crosshair;
}
.text-overlay {
  position: absolute;
  border: 1px dashed var(--color-accent, #007aff);
  background: transparent;
  outline: none;
  font-family: -apple-system, system-ui, sans-serif;
  min-width: 60px;
  padding: 2px 4px;
  z-index: 10;
}

/* ─── OCR 文字块高亮 ─── */
.ocr-overlay {
  position: absolute;
  inset: 0;
  z-index: 8;
  pointer-events: none;
}
.ocr-overlay.dimmed {
  opacity: 0.4;
}
.ocr-block {
  position: absolute;
  box-sizing: border-box;
  border: 1.5px solid rgba(0, 122, 255, 0.9);
  background: rgba(0, 122, 255, 0.12);
  border-radius: 3px;
  pointer-events: auto;
  cursor: pointer;
  transition:
    background 0.12s,
    box-shadow 0.12s;
}
.ocr-block:hover {
  background: rgba(0, 122, 255, 0.28);
  box-shadow: 0 0 0 1px rgba(0, 122, 255, 0.6);
}
.ocr-block.active {
  background: rgba(0, 122, 255, 0.38);
  box-shadow: 0 0 0 1px rgba(0, 122, 255, 0.8);
}

/* ─── OCR 结果面板（右侧弹出，可拖拽调宽） ─── */
.ocr-panel {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  width: 280px;
  min-width: 200px;
  max-width: 520px;
  border-left: 1px solid var(--color-border-light, #e0e0e0);
  background: var(--color-bg-secondary, #f7f7f7);
  z-index: 20;
  box-shadow: -4px 0 12px rgba(0, 0, 0, 0.06);
}
.ocr-resizer {
  position: absolute;
  left: -3px;
  top: 0;
  bottom: 0;
  width: 6px;
  cursor: col-resize;
  z-index: 21;
}
.ocr-resizer:hover {
  background: rgba(0, 122, 255, 0.25);
}
.ocr-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  flex-shrink: 0;
}
.ocr-title {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-secondary, #666);
  flex: 1;
}
.ocr-copy {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border: 1px solid var(--color-border, #ddd);
  border-radius: 4px;
  font-size: 10px;
  cursor: pointer;
  background: var(--color-bg-primary, #fff);
  color: var(--color-text-secondary, #666);
}
.ocr-copy:hover:not(:disabled) {
  background: var(--color-accent, #007aff);
  color: #fff;
  border-color: var(--color-accent, #007aff);
}
.ocr-copy:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.ocr-close {
  width: 18px;
  height: 18px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary, #999);
  cursor: pointer;
  font-size: 12px;
  flex-shrink: 0;
}
.ocr-close:hover {
  color: var(--color-error, #ff3b30);
}
.ocr-status {
  padding: 8px 12px;
  font-size: 11px;
  color: var(--color-text-tertiary, #999);
}
.ocr-text {
  flex: 1;
  min-height: 0;
  padding: 8px 12px;
  border: none;
  resize: none;
  outline: none;
  background: var(--color-bg-primary, #fff);
  color: var(--color-text-primary, #333);
  font-family: 'SF Mono', Menlo, monospace;
  font-size: 11px;
  line-height: 1.5;
}
.ocr-hint {
  padding: 4px 12px 6px;
  font-size: 9px;
  color: var(--color-text-tertiary, #999);
  flex-shrink: 0;
}
</style>
