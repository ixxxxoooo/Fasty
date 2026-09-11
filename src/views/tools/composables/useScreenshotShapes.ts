// @author ixxxxoooo
// 截图编辑器 — 标注图形状态、绘制、选择/变换、撤销重做与图层顺序

import type { Ref } from 'vue';
import type { DrawShape, MosaicMode, ResizeHandle, Tool } from '../types';
import { ArrowRight, Circle, Grid3x3, Highlighter, Minus, MousePointer, PenTool, Square, Type } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

/** 预设颜色列表 */
export const SCREENSHOT_COLORS = [
  '#ff3b30',
  '#ff9500',
  '#ffcc00',
  '#34c759',
  '#007aff',
  '#5856d6',
  '#af52de',
  '#000000',
  '#ffffff',
];

export interface UseScreenshotShapesOptions {
  editImage: Ref<HTMLImageElement | null>
  imgW: Ref<number>
  imgH: Ref<number>
  dpr: Ref<number>
}

export interface Bounds {
  x: number
  y: number
  w: number
  h: number
}

/**
 * 标注图形 composable
 * 负责 shapes 状态、drawShape 绘制、撤销/重做、选中/变换、图层与导出合成
 */
export function useScreenshotShapes(options: UseScreenshotShapesOptions) {
  const { editImage, imgW, imgH, dpr } = options;
  const { t } = useI18n();

  const currentTool = ref<Tool>('select');
  const currentColor = ref('#ff3b30');
  const currentLineWidth = ref(3);
  const currentFontSize = ref(16);
  const currentFill = ref('');
  const currentFillAlpha = ref(0.4);
  const currentArrowSize = ref(4);
  const currentFontFamily = ref('-apple-system, system-ui, sans-serif');
  const currentTextBackground = ref('');
  const currentHighlightAlpha = ref(0.35);
  const currentMosaicMode = ref<MosaicMode>('block');
  const currentMosaicBlockSize = ref(12);

  const shapes = ref<DrawShape[]>([]);
  const undoStack = ref<DrawShape[][]>([]);
  const redoStack = ref<DrawShape[][]>([]);
  const isDrawing = ref(false);
  const currentShape = ref<DrawShape | null>(null);
  const stepCounter = ref(0);
  const selectedId = ref<number | null>(null);
  let idCounter = 0;

  const lineWidthOptions = [1, 2, 3, 5, 8].map(w => ({ value: w, label: `${w}px` }));
  const mosaicBlockOptions = [8, 12, 16, 24, 32].map(v => ({ value: v, label: `${v}px` }));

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

  /** 重置全部标注状态（加载新图时调用） */
  function resetShapes() {
    shapes.value = [];
    undoStack.value = [];
    redoStack.value = [];
    stepCounter.value = 0;
    isDrawing.value = false;
    currentShape.value = null;
    selectedId.value = null;
    idCounter = 0;
  }

  function nextShapeId(): number {
    return ++idCounter;
  }

  function pushUndo() {
    undoStack.value.push([...shapes.value]);
    redoStack.value = [];
  }

  function syncStepCounter() {
    stepCounter.value = shapes.value.filter(s => s.type === 'step').length;
  }

  function undo() {
    if (!undoStack.value.length)
      return;
    redoStack.value.push([...shapes.value]);
    shapes.value = undoStack.value.pop()!;
    selectedId.value = null;
    syncStepCounter();
  }

  function redo() {
    if (!redoStack.value.length)
      return;
    undoStack.value.push([...shapes.value]);
    shapes.value = redoStack.value.pop()!;
    selectedId.value = null;
    syncStepCounter();
  }

  function clearAll() {
    if (!shapes.value.length)
      return;
    pushUndo();
    shapes.value = [];
    stepCounter.value = 0;
    selectedId.value = null;
  }

  // ─────────── 选中 / 命中 / 变换 ───────────

  const selectedShape = computed(() => shapes.value.find(s => s.id === selectedId.value) ?? null);

  /** 计算图形包围盒（含少许 padding） */
  function shapeBounds(shape: DrawShape): Bounds {
    const pad = 4;
    const x1 = Math.min(shape.x, shape.x2 ?? shape.x) - pad;
    const y1 = Math.min(shape.y, shape.y2 ?? shape.y) - pad;
    const x2 = Math.max(shape.x, shape.x2 ?? shape.x) + pad;
    const y2 = Math.max(shape.y, shape.y2 ?? shape.y) + pad;
    if (shape.type === 'text') {
      const fs = shape.fontSize ?? 16;
      const w = (shape.text?.length ?? 1) * fs * 0.6;
      return { x: shape.x - 2, y: shape.y - fs, w: w + 4, h: fs + 6 };
    }
    if (shape.type === 'step') {
      const r = Math.max(12, shape.lineWidth * 4) + 4;
      return { x: shape.x - r, y: shape.y - r, w: r * 2, h: r * 2 };
    }
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }

  function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0)
      return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  /** 命中测试单个图形（返回 true 命中） */
  function hitTestShape(shape: DrawShape, px: number, py: number, tolerance: number): boolean {
    if (shape.type === 'line' || shape.type === 'arrow') {
      const tol = Math.max(tolerance, shape.lineWidth);
      return distToSegment(px, py, shape.x, shape.y, shape.x2 ?? shape.x, shape.y2 ?? shape.y) <= tol;
    }
    if (shape.type === 'pen' && shape.points?.length) {
      const tol = Math.max(tolerance, shape.lineWidth);
      for (let i = 0; i < shape.points.length - 1; i++) {
        if (
          distToSegment(px, py, shape.points[i].x, shape.points[i].y, shape.points[i + 1].x, shape.points[i + 1].y)
          <= tol
        ) {
          return true;
        }
      }
      return false;
    }
    const b = shapeBounds(shape);
    return px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
  }

  /** 返回 (px,py) 处最上层图形 ID；未命中返回 null */
  function shapeIdAt(px: number, py: number, tolerance: number): number | null {
    for (let i = shapes.value.length - 1; i >= 0; i--) {
      const s = shapes.value[i];
      if (s.id !== undefined && hitTestShape(s, px, py, tolerance))
        return s.id;
    }
    return null;
  }

  function selectShapeAt(px: number, py: number, tolerance: number): boolean {
    const id = shapeIdAt(px, py, tolerance);
    selectedId.value = id;
    return id !== null;
  }

  /** 移动选中图形 */
  function moveSelected(dx: number, dy: number): void {
    const s = selectedShape.value;
    if (!s)
      return;
    s.x += dx;
    s.y += dy;
    if (s.x2 !== undefined)
      s.x2 += dx;
    if (s.y2 !== undefined)
      s.y2 += dy;
    if (s.points) {
      for (const p of s.points) {
        p.x += dx;
        p.y += dy;
      }
    }
  }

  function isResizable(shape: DrawShape): boolean {
    return shape.type === 'rect' || shape.type === 'circle' || shape.type === 'highlight' || shape.type === 'mosaic';
  }

  /** 按手柄调整选中图形（text/step/pen 退化为整体移动） */
  function resizeSelected(handle: ResizeHandle, dx: number, dy: number, minSize: number): void {
    const s = selectedShape.value;
    if (!s)
      return;
    if (!isResizable(s)) {
      moveSelected(dx, dy);
      return;
    }
    // 使用无 padding 的原始边界，避免 padding 泄漏进坐标
    const rx1 = Math.min(s.x, s.x2 ?? s.x);
    const ry1 = Math.min(s.y, s.y2 ?? s.y);
    const rx2 = Math.max(s.x, s.x2 ?? s.x);
    const ry2 = Math.max(s.y, s.y2 ?? s.y);
    const leftFixed = !handle.includes('w');
    const topFixed = !handle.includes('n');
    const rightFixed = !handle.includes('e');
    const bottomFixed = !handle.includes('s');
    let left = leftFixed ? rx1 : rx1 + dx;
    let top = topFixed ? ry1 : ry1 + dy;
    const right = rightFixed ? rx2 : rx2 + dx;
    const bottom = bottomFixed ? ry2 : ry2 + dy;
    if (!leftFixed)
      left = Math.min(left, right - minSize);
    if (!topFixed)
      top = Math.min(top, bottom - minSize);

    // 归一化到原图坐标
    const nx = Math.min(left, right);
    const ny = Math.min(top, bottom);
    const nw = Math.abs(right - left);
    const nh = Math.abs(bottom - top);
    // 起点决定朝向
    const sx = s.x <= (s.x2 ?? s.x) ? nx : nx + nw;
    const sy = s.y <= (s.y2 ?? s.y) ? ny : ny + nh;
    const ex = s.x <= (s.x2 ?? s.x) ? nx + nw : nx;
    const ey = s.y <= (s.y2 ?? s.y) ? ny + nh : ny;
    s.x = sx;
    s.y = sy;
    s.x2 = ex;
    s.y2 = ey;
  }

  function deleteSelected(): void {
    const s = selectedShape.value;
    if (!s)
      return;
    pushUndo();
    shapes.value = shapes.value.filter(x => x.id !== s.id);
    selectedId.value = null;
    syncStepCounter();
  }

  /** 图层上移一层 */
  function bringForward(): void {
    const s = selectedShape.value;
    if (!s)
      return;
    const idx = shapes.value.findIndex(x => x.id === s.id);
    if (idx >= 0 && idx < shapes.value.length - 1) {
      pushUndo();
      const arr = [...shapes.value];
      [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
      shapes.value = arr;
    }
  }

  /** 图层下移一层 */
  function sendBackward(): void {
    const s = selectedShape.value;
    if (!s)
      return;
    const idx = shapes.value.findIndex(x => x.id === s.id);
    if (idx > 0) {
      pushUndo();
      const arr = [...shapes.value];
      [arr[idx], arr[idx - 1]] = [arr[idx - 1], arr[idx]];
      shapes.value = arr;
    }
  }

  // ─────────── 绘制 ───────────

  /**
   * 绘制单个标注图形
   * @param compensate 补偿系数，使 lineWidth/fontSize 不随缩放变化
   */
  function drawShape(ctx: CanvasRenderingContext2D, shape: DrawShape, compensate: number = 1) {
    ctx.save();
    ctx.strokeStyle = shape.color;
    ctx.fillStyle = shape.color;
    ctx.lineWidth = shape.lineWidth * compensate;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    switch (shape.type) {
      case 'rect': {
        const x = shape.x;
        const y = shape.y;
        const w = (shape.x2 ?? x) - x;
        const h = (shape.y2 ?? y) - y;
        if (shape.fill) {
          ctx.globalAlpha = shape.fillAlpha ?? 0.4;
          ctx.fillStyle = shape.fill;
          ctx.fillRect(x, y, w, h);
          ctx.globalAlpha = 1;
        }
        ctx.strokeRect(x, y, w, h);
        break;
      }
      case 'circle': {
        const rx = Math.abs(((shape.x2 ?? shape.x) - shape.x) / 2);
        const ry = Math.abs(((shape.y2 ?? shape.y) - shape.y) / 2);
        const cx = (shape.x + (shape.x2 ?? shape.x)) / 2;
        const cy = (shape.y + (shape.y2 ?? shape.y)) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        if (shape.fill) {
          ctx.globalAlpha = shape.fillAlpha ?? 0.4;
          ctx.fillStyle = shape.fill;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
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
        const hl = Math.max(10 * compensate, shape.lineWidth * compensate * (shape.arrowSize ?? 4));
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
          // 中点二次贝塞尔平滑
          for (let i = 1; i < shape.points.length - 1; i++) {
            const midX = (shape.points[i].x + shape.points[i + 1].x) / 2;
            const midY = (shape.points[i].y + shape.points[i + 1].y) / 2;
            ctx.quadraticCurveTo(shape.points[i].x, shape.points[i].y, midX, midY);
          }
          const last = shape.points[shape.points.length - 1];
          ctx.lineTo(last.x, last.y);
          ctx.stroke();
        }
        break;
      case 'text': {
        const fs = (shape.fontSize ?? 16) * compensate;
        const family = shape.fontFamily ?? '-apple-system, system-ui, sans-serif';
        if (shape.text) {
          ctx.font = `${fs}px ${family}`;
          if (shape.textBackground) {
            const w = ctx.measureText(shape.text).width;
            const pad = fs * 0.25;
            ctx.fillStyle = shape.textBackground;
            ctx.fillRect(shape.x - pad, shape.y - fs, w + pad * 2, fs + pad * 2);
          }
          ctx.fillStyle = shape.color;
          ctx.fillText(shape.text, shape.x, shape.y);
        }
        break;
      }
      case 'highlight': {
        ctx.globalAlpha = shape.highlightAlpha ?? 0.35;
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
        const bs = Math.max(8, shape.mosaicBlockSize ?? shape.lineWidth * 3);
        const x1 = Math.min(shape.x, shape.x2 ?? shape.x);
        const y1 = Math.min(shape.y, shape.y2 ?? shape.y);
        const x2 = Math.max(shape.x, shape.x2 ?? shape.x);
        const y2 = Math.max(shape.y, shape.y2 ?? shape.y);
        if ((shape.mosaicMode ?? 'block') === 'blur') {
          ctx.save();
          ctx.filter = `blur(${bs}px)`;
          ctx.beginPath();
          ctx.rect(x1, y1, x2 - x1, y2 - y1);
          ctx.clip();
          ctx.drawImage(editImage.value, 0, 0);
          ctx.restore();
          break;
        }
        const tc = document.createElement('canvas');
        tc.width = editImage.value.width;
        tc.height = editImage.value.height;
        const tctx = tc.getContext('2d')!;
        tctx.drawImage(editImage.value, 0, 0);
        // 单次读取像素缓冲，避免每个马赛克块触发一次 Canvas GPU 读回。
        const pixels = tctx.getImageData(0, 0, tc.width, tc.height).data;
        for (let by = Math.max(0, y1); by < Math.min(y2, tc.height); by += bs) {
          for (let bx = Math.max(0, x1); bx < Math.min(x2, tc.width); bx += bs) {
            const offset = (Math.floor(by) * tc.width + Math.floor(bx)) * 4;
            ctx.fillStyle = `rgb(${pixels[offset]},${pixels[offset + 1]},${pixels[offset + 2]})`;
            ctx.fillRect(bx, by, Math.min(bs, x2 - bx), Math.min(bs, y2 - by));
          }
        }
        break;
      }
    }
    ctx.restore();
  }

  /** 异步编码标注图片，避免 toDataURL 同步 PNG 编码阻塞交互。 */
  async function exportImageBlob(): Promise<Blob> {
    if (!editImage.value)
      throw new Error('No image to export');
    const c = document.createElement('canvas');
    c.width = imgW.value;
    c.height = imgH.value;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(editImage.value, 0, 0);
    const exportCompensate = dpr.value;
    for (const s of shapes.value) drawShape(ctx, s, exportCompensate);
    return new Promise<Blob>((resolve, reject) => {
      c.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Image encoding failed'))), 'image/png');
    });
  }

  return {
    currentTool,
    currentColor,
    currentLineWidth,
    currentFontSize,
    currentFill,
    currentFillAlpha,
    currentArrowSize,
    currentFontFamily,
    currentTextBackground,
    currentHighlightAlpha,
    currentMosaicMode,
    currentMosaicBlockSize,
    lineWidthOptions,
    mosaicBlockOptions,
    shapes,
    undoStack,
    redoStack,
    isDrawing,
    currentShape,
    stepCounter,
    selectedId,
    selectedShape,
    tools,
    resetShapes,
    nextShapeId,
    pushUndo,
    undo,
    redo,
    clearAll,
    drawShape,
    exportImageBlob,
    shapeBounds,
    shapeIdAt,
    selectShapeAt,
    moveSelected,
    resizeSelected,
    deleteSelected,
    bringForward,
    sendBackward,
  };
}
