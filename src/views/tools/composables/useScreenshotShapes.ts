// @author ixxxxoooo
// 截图编辑器 — 标注图形状态与绘制

import type { Ref } from 'vue';
import type { DrawShape, Tool } from '../types';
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

/**
 * 标注图形 composable
 * 负责 shapes 状态、drawShape 绘制、撤销/重做、导出合成
 */
export function useScreenshotShapes(options: UseScreenshotShapesOptions) {
  const { editImage, imgW, imgH, dpr } = options;
  const { t } = useI18n();

  const currentTool = ref<Tool>('select');
  const currentColor = ref('#ff3b30');
  const currentLineWidth = ref(3);
  const currentFontSize = ref(16);
  const shapes = ref<DrawShape[]>([]);
  const undoStack = ref<DrawShape[][]>([]);
  const redoStack = ref<DrawShape[][]>([]);
  const isDrawing = ref(false);
  const currentShape = ref<DrawShape | null>(null);
  const stepCounter = ref(0);

  const lineWidthOptions = [1, 2, 3, 5, 8].map(w => ({ value: w, label: `${w}px` }));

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
    syncStepCounter();
  }

  function redo() {
    if (!redoStack.value.length)
      return;
    undoStack.value.push([...shapes.value]);
    shapes.value = redoStack.value.pop()!;
    syncStepCounter();
  }

  function clearAll() {
    if (!shapes.value.length)
      return;
    pushUndo();
    shapes.value = [];
    stepCounter.value = 0;
  }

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
    lineWidthOptions,
    shapes,
    undoStack,
    redoStack,
    isDrawing,
    currentShape,
    stepCounter,
    tools,
    resetShapes,
    pushUndo,
    undo,
    redo,
    clearAll,
    drawShape,
    exportImageBlob,
  };
}
