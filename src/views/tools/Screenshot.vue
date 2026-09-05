<!-- @author ixxxxoooo -->
<!-- 截图工具 — 区域/窗口/全屏截图、Canvas 编辑器、钉到桌面 -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, inject, watch, type Ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { useRoute } from 'vue-router';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import {
  Camera, Monitor, AppWindow, Scan, Copy, Check, Download,
  Pin, Trash2, RotateCcw, Type, ArrowRight, Square,
  Circle, Minus, PenTool, Eraser, Grid3x3, Pipette,
  Undo2, Redo2, X, Settings, ChevronLeft, Loader2,
  ZoomIn, ZoomOut,
} from 'lucide-vue-next';
import { logger } from '@/utils/logger';

// ═══════════ 类型 ═══════════

interface ScreenshotRecord {
  id: string;
  path: string;
  thumbnail: string;
  width: number;
  height: number;
  created_at: string;
}

type Tool = 'select' | 'rect' | 'circle' | 'arrow' | 'line' | 'text' | 'pen' | 'mosaic';

interface DrawShape {
  type: Tool;
  x: number; y: number;
  x2?: number; y2?: number;
  width?: number; height?: number;
  color: string;
  lineWidth: number;
  text?: string;
  points?: { x: number; y: number }[];
  fontSize?: number;
}

// ═══════════ 状态 ═══════════

const pluginData = inject<Record<string, string>>('pluginData', {});
const initialCommand = inject<Ref<string>>('initialCommand');
const route = useRoute();
const view = ref<'home' | 'editor'>('home');
const history = ref<ScreenshotRecord[]>([]);
const isCapturing = ref(false);
const copiedField = ref('');
let copyTimer: ReturnType<typeof setTimeout> | null = null;

// 编辑器状态
const canvasRef = ref<HTMLCanvasElement | null>(null);
const editImage = ref<HTMLImageElement | null>(null);
const editImageSrc = ref('');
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
const drawStartX = ref(0);
const drawStartY = ref(0);
const canvasWidth = ref(600);
const canvasHeight = ref(400);
const canvasScale = ref(1);
const textInputRef = ref<HTMLInputElement | null>(null);
const textInputVisible = ref(false);
const textInputX = ref(0);
const textInputY = ref(0);
const textInputValue = ref('');
const isSaving = ref(false);

const colors = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#007aff', '#5856d6', '#af52de', '#000000', '#ffffff'];

/** 判断是否为独立编辑器窗口 */
const isStandalone = computed(() => {
  const win = getCurrentWebviewWindow();
  return win.label !== 'launcher';
});

/** 关闭独立编辑器窗口 */
async function closeEditor() {
  try {
    const win = getCurrentWebviewWindow();
    await win.close();
  } catch {
    try {
      const win = getCurrentWebviewWindow();
      await win.destroy();
    } catch {
      window.close();
    }
  }
}

// ═══════════ 截图操作 ═══════════

/**
 * 执行截图并弹出独立预览/编辑窗口
 * @param mode 截图模式
 */
async function doCapture(mode: 'area' | 'fullscreen' | 'window') {
  isCapturing.value = true;
  try {
    const win = getCurrentWebviewWindow();
    await win.hide();
    await new Promise(r => setTimeout(r, 300));

    const cmd = mode === 'area' ? 'capture_area' : mode === 'fullscreen' ? 'capture_fullscreen' : 'capture_window';
    const path = await invoke<string>(cmd);

    // 获取截图尺寸信息，弹出独立编辑窗口
    const dataUrl = await invoke<string>('read_image_as_base64', { path });
    const img = new Image();
    await new Promise<void>((resolve) => {
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = dataUrl;
    });

    // 计算独立窗口大小 — 适配截图尺寸，加上工具栏和操作栏
    const toolbarH = 46;
    const actionBarH = 42;
    const maxW = Math.min(img.width + 20, 1200);
    const maxH = Math.min(img.height + toolbarH + actionBarH + 20, 900);
    const winW = Math.max(maxW, 400);
    const winH = Math.max(maxH, 300);

    // 获取鼠标位置附近弹出
    const sf = await win.scaleFactor();
    const pos = await win.outerPosition();
    const logicalX = pos.x / sf;
    const logicalY = pos.y / sf;

    const editorId = `screenshot-editor-${Date.now()}`;
    const encodedPath = encodeURIComponent(path);
    const editorWin = new WebviewWindow(editorId, {
      url: `/#/plugin/screenshot?command=capture&file=${encodedPath}`,
      width: Math.min(winW, 900),
      height: Math.min(winH, 700),
      minWidth: 400,
      minHeight: 300,
      x: logicalX,
      y: logicalY,
      decorations: false,
      transparent: true,
      shadow: true,
      resizable: true,
      skipTaskbar: false,
      title: '截图编辑器',
    });
    logger.info('screenshot', `弹出独立编辑窗口: ${editorId}, 尺寸: ${winW}x${winH}`);
  } catch (e: any) {
    const win = getCurrentWebviewWindow();
    await win.show();
    if (!String(e).includes('取消')) logger.error('screenshot', `${mode}截图失败`, e);
  } finally {
    isCapturing.value = false;
  }
}

async function captureArea() { await doCapture('area'); }
async function captureFullscreen() { await doCapture('fullscreen'); }
async function captureWindow() { await doCapture('window'); }

// ═══════════ 编辑器 ═══════════

/** 缩放级别 */
const zoomLevel = ref(1);
const dpr = ref(window.devicePixelRatio || 2);

async function openEditor(filePath: string) {
  editFilePath.value = filePath;
  const dataUrl = await invoke<string>('read_image_as_base64', { path: filePath });
  editImageSrc.value = dataUrl;
  dpr.value = window.devicePixelRatio || 2;

  const img = new Image();
  img.onload = () => {
    editImage.value = img;
    // 计算初始缩放比例 — 适配容器
    const containerW = window.innerWidth - 40;
    const containerH = window.innerHeight - 120;
    const fitScale = Math.min(containerW / img.width, containerH / img.height, 1);
    zoomLevel.value = fitScale;
    canvasScale.value = fitScale;
    canvasWidth.value = Math.floor(img.width * fitScale);
    canvasHeight.value = Math.floor(img.height * fitScale);
    shapes.value = [];
    undoStack.value = [];
    redoStack.value = [];
    view.value = 'editor';
    nextTick(() => redrawCanvas());
  };
  img.src = dataUrl;
}

/** 缩放画布 */
function setZoom(level: number) {
  if (!editImage.value) return;
  zoomLevel.value = Math.max(0.1, Math.min(5, level));
  canvasScale.value = zoomLevel.value;
  canvasWidth.value = Math.floor(editImage.value.width * zoomLevel.value);
  canvasHeight.value = Math.floor(editImage.value.height * zoomLevel.value);
  nextTick(() => redrawCanvas());
}

/** 滚轮缩放画布 — 直接滚动即可缩放，支持 ctrl/meta 兼容 */
function onCanvasWheel(e: WheelEvent) {
  e.preventDefault();
  const delta = e.deltaY > 0 ? -0.1 : 0.1;
  setZoom(zoomLevel.value + delta);
}

/** 缩放百分比显示 */
const zoomPercent = computed(() => Math.round(zoomLevel.value * 100));

function redrawCanvas() {
  const canvas = canvasRef.value;
  if (!canvas || !editImage.value) return;

  // 高 DPI 支持：canvas 内部分辨率 = 显示尺寸 × devicePixelRatio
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

  // 绘制所有形状
  for (const shape of shapes.value) {
    drawShapeOnCanvas(ctx, shape);
  }
  // 绘制当前正在画的形状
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
      // 箭头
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
    case 'mosaic': {
      if (!editImage.value) break;
      const blockSize = Math.max(8, shape.lineWidth * 3);
      const x1m = Math.min(shape.x, shape.x2 ?? shape.x);
      const y1m = Math.min(shape.y, shape.y2 ?? shape.y);
      const x2m = Math.max(shape.x, shape.x2 ?? shape.x);
      const y2m = Math.max(shape.y, shape.y2 ?? shape.y);
      // 在临时 canvas 上获取原始像素
      const tmpCanvas = document.createElement('canvas');
      tmpCanvas.width = editImage.value.width;
      tmpCanvas.height = editImage.value.height;
      const tmpCtx = tmpCanvas.getContext('2d')!;
      tmpCtx.drawImage(editImage.value, 0, 0);
      // 按比例转换坐标到原图尺寸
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
  isDrawing.value = true;
  const pos = getCanvasPos(e);
  drawStartX.value = pos.x;
  drawStartY.value = pos.y;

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
  redrawCanvas();
}

function redo() {
  if (redoStack.value.length === 0) return;
  undoStack.value.push([...shapes.value]);
  shapes.value = redoStack.value.pop()!;
  redrawCanvas();
}

function clearAnnotations() {
  if (shapes.value.length === 0) return;
  pushUndo();
  shapes.value = [];
  redrawCanvas();
}

// ═══════════ 保存/复制/钉到桌面 ═══════════

function getCanvasDataUrl(): string {
  // 渲染到原始尺寸 canvas
  if (!editImage.value) return '';
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = editImage.value.width;
  tmpCanvas.height = editImage.value.height;
  const ctx = tmpCanvas.getContext('2d')!;
  ctx.drawImage(editImage.value, 0, 0);
  // 缩放标注
  const scale = 1 / canvasScale.value;
  ctx.save();
  ctx.scale(scale, scale);
  // 重新在原尺寸上绘制
  ctx.restore();
  // 实际上需要按原始尺寸重画标注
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
    logger.error('screenshot', '复制到剪贴板失败', e);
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
    logger.error('screenshot', '保存失败', e);
  } finally {
    isSaving.value = false;
  }
}

async function pinToDesktop() {
  try {
    const dataUrl = getCanvasDataUrl();
    const win = getCurrentWebviewWindow();
    const pos = await win.outerPosition();
    const sf = await win.scaleFactor();
    const logicalX = pos.x / sf;
    const logicalY = pos.y / sf;

    const pinId = `pin-${Date.now()}`;
    const encodedData = encodeURIComponent(dataUrl);

    const pinWin = new WebviewWindow(pinId, {
      url: `/#/pin?type=image&content=${encodedData}`,
      width: Math.min(canvasWidth.value + 40, 800),
      height: Math.min(canvasHeight.value + 60, 600),
      x: logicalX + 20,
      y: logicalY + 20,
      decorations: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: true,
      skipTaskbar: true,
    });
    showCopied('pin');
  } catch (e) {
    logger.error('screenshot', '钉到桌面失败', e);
  }
}

// ═══════════ 历史记录 ═══════════

async function loadHistory() {
  try {
    history.value = await invoke<ScreenshotRecord[]>('get_screenshot_history', { limit: 50 });
  } catch (e) {
    logger.error('screenshot', '加载历史记录失败', e);
  }
}

async function deleteRecord(id: string) {
  try {
    await invoke('delete_screenshot', { id });
    history.value = history.value.filter(r => r.id !== id);
  } catch (e) {
    logger.error('screenshot', '删除记录失败', e);
  }
}

async function openRecord(record: ScreenshotRecord) {
  try {
    await openEditor(record.path);
  } catch (e) {
    logger.error('screenshot', '打开截图失败', e);
  }
}

function showCopied(field: string) {
  copiedField.value = field;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedField.value = ''), 1500);
}

function backToHome() {
  view.value = 'home';
  editImageSrc.value = '';
  shapes.value = [];
  loadHistory();
}

// ═══════════ 工具选择 ═══════════

const tools: { key: Tool; icon: any; label: string }[] = [
  { key: 'rect', icon: Square, label: '矩形' },
  { key: 'circle', icon: Circle, label: '椭圆' },
  { key: 'arrow', icon: ArrowRight, label: '箭头' },
  { key: 'line', icon: Minus, label: '直线' },
  { key: 'pen', icon: PenTool, label: '画笔' },
  { key: 'text', icon: Type, label: '文字' },
  { key: 'mosaic', icon: Grid3x3, label: '马赛克' },
];

// ESC 关闭独立编辑器窗口
function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (textInputVisible.value) {
      textInputVisible.value = false;
      return;
    }
    if (isStandalone.value) {
      void closeEditor();
    } else if (view.value === 'editor') {
      backToHome();
    }
  }
  // Cmd+Z 撤销，Cmd+Shift+Z 重做
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  }
  // Cmd+C 复制到剪贴板（编辑器模式）
  if ((e.metaKey || e.ctrlKey) && e.key === 'c' && view.value === 'editor') {
    void copyToClipboard();
  }
}

onMounted(async () => {
  // 注册全局键盘事件
  document.addEventListener('keydown', handleKeydown);

  await loadHistory();

  // 从 URL query 中检查是否有截图文件（快捷键直接截图后跳转）
  const fileParam = route.query.file;
  if (typeof fileParam === 'string' && fileParam) {
    await openEditor(fileParam);
    return;
  }

  // 检查 initialCommand — 快捷键直接触发具体截图命令
  const cmd = initialCommand?.value;
  if (cmd === 'area') {
    await captureArea();
  } else if (cmd === 'fullscreen') {
    await captureFullscreen();
  } else if (cmd === 'window') {
    await captureWindow();
  }
});

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown);
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<template>
  <div class="screenshot-plugin">
    <!-- ═══════════ 首页 ═══════════ -->
    <template v-if="view === 'home'">
      <div class="capture-buttons">
        <button class="capture-btn primary" @click="captureArea" :disabled="isCapturing">
          <Scan :size="18" />
          <div class="btn-text">
            <span class="btn-title">区域截图</span>
            <span class="btn-desc">框选屏幕区域</span>
          </div>
        </button>
        <button class="capture-btn" @click="captureWindow" :disabled="isCapturing">
          <AppWindow :size="18" />
          <div class="btn-text">
            <span class="btn-title">窗口截图</span>
            <span class="btn-desc">点击选择窗口</span>
          </div>
        </button>
        <button class="capture-btn" @click="captureFullscreen" :disabled="isCapturing">
          <Monitor :size="18" />
          <div class="btn-text">
            <span class="btn-title">全屏截图</span>
            <span class="btn-desc">截取整个屏幕</span>
          </div>
        </button>
      </div>

      <div v-if="isCapturing" class="capturing-hint">
        <Loader2 :size="14" class="spin" /> 正在截图，请在屏幕上操作...
      </div>

      <div class="history-section">
        <div class="history-header">
          <span class="history-title">截图历史</span>
          <span class="history-count">{{ history.length }} 张</span>
        </div>

        <div v-if="history.length > 0" class="history-grid">
          <div v-for="record in history" :key="record.id" class="history-item" @click="openRecord(record)">
            <div class="thumb-wrap">
              <img :src="`data:image/png;base64,${record.thumbnail}`" alt="截图" class="thumb-img" />
              <div class="thumb-overlay">
                <button class="thumb-action" @click.stop="deleteRecord(record.id)" title="删除">
                  <Trash2 :size="12" />
                </button>
              </div>
            </div>
            <div class="history-meta">
              <span class="meta-size">{{ record.width }}×{{ record.height }}</span>
              <span class="meta-time">{{ record.created_at.slice(5) }}</span>
            </div>
          </div>
        </div>
        <div v-else class="empty-history">
          <Camera :size="24" />
          <p>暂无截图记录，点击上方按钮开始截图</p>
        </div>
      </div>
    </template>

    <!-- ═══════════ 编辑器 ═══════════ -->
    <template v-if="view === 'editor'">
      <!-- 独立窗口时的拖拽栏 -->
      <div v-if="isStandalone" class="editor-drag-bar" data-tauri-drag-region>
        <span class="drag-title">截图编辑器</span>
        <button class="drag-close-btn" @click="closeEditor"><X :size="12" /></button>
      </div>
      <div class="editor-toolbar">
        <button class="toolbar-btn back" @click="backToHome"><ChevronLeft :size="14" /> 返回</button>
        <div class="toolbar-divider" />

        <button
          v-for="tool in tools" :key="tool.key"
          :class="['toolbar-btn', { active: currentTool === tool.key }]"
          @click="currentTool = tool.key"
          :title="tool.label"
        >
          <component :is="tool.icon" :size="14" />
        </button>

        <div class="toolbar-divider" />

        <div class="color-picker">
          <button
            v-for="c in colors" :key="c"
            :class="['color-dot', { active: currentColor === c }]"
            :style="{ background: c }"
            @click="currentColor = c"
          />
        </div>

        <div class="toolbar-divider" />

        <select v-model.number="currentLineWidth" class="line-width-select">
          <option :value="1">1px</option>
          <option :value="2">2px</option>
          <option :value="3">3px</option>
          <option :value="5">5px</option>
          <option :value="8">8px</option>
        </select>

        <div class="toolbar-spacer" />

        <button class="toolbar-btn" @click="undo" :disabled="undoStack.length === 0" title="撤销"><Undo2 :size="14" /></button>
        <button class="toolbar-btn" @click="redo" :disabled="redoStack.length === 0" title="重做"><Redo2 :size="14" /></button>
        <button class="toolbar-btn" @click="clearAnnotations" :disabled="shapes.length === 0" title="清除标注"><Eraser :size="14" /></button>
      </div>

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

      <div class="editor-actions">
        <!-- 缩放控制 -->
        <div class="zoom-controls">
          <button class="action-icon-btn small" @click="setZoom(zoomLevel - 0.1)" title="缩小" :disabled="zoomLevel <= 0.1">
            <ZoomOut :size="14" />
          </button>
          <span class="zoom-label">{{ zoomPercent }}%</span>
          <button class="action-icon-btn small" @click="setZoom(zoomLevel + 0.1)" title="放大" :disabled="zoomLevel >= 5">
            <ZoomIn :size="14" />
          </button>
          <button class="action-icon-btn small" @click="setZoom(1)" title="原始尺寸">1:1</button>
        </div>

        <div class="action-spacer" />

        <!-- 操作按钮 -->
        <button class="action-icon-btn" @click="copyToClipboard" title="复制到剪贴板">
          <Check v-if="copiedField === 'copy'" :size="16" class="copied" />
          <Copy v-else :size="16" />
        </button>
        <button class="action-icon-btn" @click="saveFile" :disabled="isSaving" title="保存到文件">
          <Check v-if="copiedField === 'save'" :size="16" class="copied" />
          <Download v-else :size="16" />
        </button>
        <button class="action-icon-btn" @click="pinToDesktop" title="钉到桌面">
          <Check v-if="copiedField === 'pin'" :size="16" class="copied" />
          <Pin v-else :size="16" />
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.screenshot-plugin { display:flex; flex-direction:column; height:100%; overflow:hidden; }

/* 独立窗口拖拽栏 */
.editor-drag-bar { height:28px; display:flex; align-items:center; justify-content:space-between; padding:0 8px 0 12px; background:var(--color-bg-secondary); border-bottom:1px solid var(--color-border-light); cursor:grab; flex-shrink:0; }
.drag-title { font-size:11px; font-weight:500; color:var(--color-text-secondary); pointer-events:none; }
.drag-close-btn { width:18px; height:18px; border:none; border-radius:50%; background:rgba(0,0,0,0.06); color:var(--color-text-tertiary); cursor:pointer; display:flex; align-items:center; justify-content:center; }
.drag-close-btn:hover { background:rgba(255,59,48,0.8); color:#fff; }

/* 首页 — 截图按钮 */
.capture-buttons { display:flex; gap:8px; padding:12px 12px 8px; flex-shrink:0; }
.capture-btn { flex:1; display:flex; align-items:center; gap:10px; padding:12px 14px; border:1px solid var(--color-border); border-radius:var(--radius-md); background:var(--color-bg-primary); color:var(--color-text-primary); cursor:pointer; transition:all 0.15s; }
.capture-btn:hover { border-color:var(--color-accent); background:color-mix(in srgb, var(--color-accent) 5%, var(--color-bg-primary)); }
.capture-btn.primary { border-color:var(--color-accent); color:var(--color-accent); }
.capture-btn:disabled { opacity:0.5; cursor:not-allowed; }
.btn-text { display:flex; flex-direction:column; gap:1px; }
.btn-title { font-size:13px; font-weight:600; }
.btn-desc { font-size:10px; color:var(--color-text-tertiary); }
.capturing-hint { display:flex; align-items:center; justify-content:center; gap:6px; padding:8px; font-size:12px; color:var(--color-text-tertiary); }

/* 历史记录 */
.history-section { flex:1; display:flex; flex-direction:column; padding:0 12px 12px; overflow:hidden; }
.history-header { display:flex; align-items:center; justify-content:space-between; padding:4px 0 8px; }
.history-title { font-size:12px; font-weight:600; color:var(--color-text-secondary); }
.history-count { font-size:11px; color:var(--color-text-tertiary); }
.history-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(120px, 1fr)); gap:8px; overflow-y:auto; flex:1; }
.history-item { border:1px solid var(--color-border-light); border-radius:var(--radius-md); overflow:hidden; cursor:pointer; transition:border-color 0.1s; }
.history-item:hover { border-color:var(--color-accent); }
.thumb-wrap { position:relative; background:var(--color-bg-tertiary); aspect-ratio:4/3; overflow:hidden; }
.thumb-img { width:100%; height:100%; object-fit:cover; }
.thumb-overlay { position:absolute; inset:0; display:flex; align-items:flex-start; justify-content:flex-end; padding:4px; opacity:0; transition:opacity 0.15s; }
.history-item:hover .thumb-overlay { opacity:1; }
.thumb-action { display:flex; align-items:center; justify-content:center; width:22px; height:22px; border:none; background:rgba(0,0,0,0.5); color:#fff; border-radius:var(--radius-sm); cursor:pointer; }
.thumb-action:hover { background:var(--color-error); }
.history-meta { display:flex; justify-content:space-between; padding:4px 6px; font-size:10px; color:var(--color-text-tertiary); }
.empty-history { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; color:var(--color-text-tertiary); }
.empty-history p { font-size:12px; }

/* 编辑器工具栏 */
.editor-toolbar { display:flex; align-items:center; gap:3px; padding:6px 8px; border-bottom:1px solid var(--color-border-light); background:var(--color-bg-secondary); flex-shrink:0; flex-wrap:wrap; }
.toolbar-btn { display:flex; align-items:center; gap:3px; padding:4px 6px; border:none; background:transparent; color:var(--color-text-secondary); border-radius:var(--radius-sm); cursor:pointer; font-size:11px; }
.toolbar-btn:hover:not(:disabled) { background:var(--color-bg-tertiary); color:var(--color-text-primary); }
.toolbar-btn.active { background:var(--color-accent); color:#fff; }
.toolbar-btn:disabled { opacity:0.3; cursor:not-allowed; }
.toolbar-btn.back { font-size:11px; }
.toolbar-divider { width:1px; height:18px; background:var(--color-border-light); margin:0 3px; flex-shrink:0; }
.toolbar-spacer { flex:1; }
.color-picker { display:flex; gap:2px; align-items:center; }
.color-dot { width:14px; height:14px; border:1.5px solid transparent; border-radius:50%; cursor:pointer; transition:transform 0.1s; }
.color-dot.active { border-color:var(--color-text-primary); transform:scale(1.2); }
.color-dot:hover { transform:scale(1.15); }
.line-width-select { padding:2px 4px; border:1px solid var(--color-border); border-radius:var(--radius-sm); font-size:10px; color:var(--color-text-primary); background:var(--color-bg-primary); cursor:pointer; outline:none; }

/* 编辑器画布 */
.editor-canvas-wrap { flex:1; display:flex; align-items:center; justify-content:center; background:var(--color-bg-tertiary); overflow:auto; position:relative; padding:8px; }
.editor-canvas { border:1px solid var(--color-border-light); border-radius:var(--radius-sm); background:#fff; box-shadow:0 2px 12px rgba(0,0,0,0.08); }
.editor-canvas.crosshair { cursor:crosshair; }
.text-input-overlay { position:absolute; border:1px dashed var(--color-accent); background:transparent; outline:none; font-family:-apple-system,system-ui,sans-serif; min-width:60px; padding:2px 4px; }

/* 编辑器操作栏 */
.editor-actions { display:flex; align-items:center; gap:4px; padding:6px 8px; border-top:1px solid var(--color-border-light); flex-shrink:0; }
.action-spacer { flex:1; }
.zoom-controls { display:flex; align-items:center; gap:2px; }
.zoom-label { font-size:11px; color:var(--color-text-tertiary); min-width:36px; text-align:center; user-select:none; }
.action-icon-btn { display:flex; align-items:center; justify-content:center; width:32px; height:32px; border:1px solid var(--color-border-light); border-radius:var(--radius-md); background:var(--color-bg-primary); color:var(--color-text-secondary); cursor:pointer; transition:all 0.1s; font-size:11px; font-weight:600; }
.action-icon-btn.small { width:26px; height:26px; font-size:10px; }
.action-icon-btn:hover:not(:disabled) { border-color:var(--color-accent); color:var(--color-accent); background:color-mix(in srgb, var(--color-accent) 5%, var(--color-bg-primary)); }
.action-icon-btn:disabled { opacity:0.3; cursor:not-allowed; }

.copied { color:var(--color-success); }
.spin { animation:spin 1s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
</style>
