// @author ixxxxoooo
// 截图编辑器 — 标注图形状态与绘制

import type { Ref } from 'vue';
import type { TranslatePatch } from '../screenshotTranslateUtils';
import type { ArrowStyle, DrawShape, Tool } from '../types';
import {
  ArrowRight,
  Circle,
  Crop,
  Eraser,
  Grid3x3,
  Highlighter,
  Minus,
  MousePointer,
  PenTool,
  Smile,
  Square,
  Type,
} from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { buildMosaicCache, drawArrow, drawMosaicStroke, strokePoints } from '../screenshotDrawUtils';
import { drawTranslatePatches } from '../screenshotTranslateUtils';
import { DEFAULT_STICKER_SIZE, SCREENSHOT_STICKERS } from '../types';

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
  const currentArrowStyle = ref<ArrowStyle>('tapered');
  const currentSticker = ref<string>(SCREENSHOT_STICKERS[0]);
  const currentStickerSize = ref(DEFAULT_STICKER_SIZE);
  const shapes = ref<DrawShape[]>([]);
  const undoStack = ref<DrawShape[][]>([]);
  const redoStack = ref<DrawShape[][]>([]);
  const isDrawing = ref(false);
  const currentShape = ref<DrawShape | null>(null);
  const stepCounter = ref(0);
  /** 选中的文字标注下标（选择工具） */
  const selectedShapeIndex = ref<number>(-1);

  const lineWidthOptions = [1, 2, 3, 5, 8].map(w => ({ value: w, label: `${w}px` }));

  const arrowStyleOptions = computed(() => [
    { value: 'tapered' as ArrowStyle, label: t('screenshotEditor.arrowStyles.tapered') },
    { value: 'filled' as ArrowStyle, label: t('screenshotEditor.arrowStyles.filled') },
    { value: 'classic' as ArrowStyle, label: t('screenshotEditor.arrowStyles.classic') },
  ]);

  const tools = computed(() => [
    { key: 'select' as Tool, icon: MousePointer, label: t('screenshotEditor.tools.select') },
    { key: 'crop' as Tool, icon: Crop, label: t('screenshotEditor.tools.crop') },
    { key: 'rect' as Tool, icon: Square, label: t('screenshotEditor.tools.rect') },
    { key: 'circle' as Tool, icon: Circle, label: t('screenshotEditor.tools.ellipse') },
    { key: 'arrow' as Tool, icon: ArrowRight, label: t('screenshotEditor.tools.arrow') },
    { key: 'line' as Tool, icon: Minus, label: t('screenshotEditor.tools.line') },
    { key: 'pen' as Tool, icon: PenTool, label: t('screenshotEditor.tools.pen') },
    { key: 'eraser' as Tool, icon: Eraser, label: t('screenshotEditor.tools.eraser') },
    { key: 'text' as Tool, icon: Type, label: t('screenshotEditor.tools.text') },
    { key: 'sticker' as Tool, icon: Smile, label: t('screenshotEditor.tools.sticker') },
    { key: 'highlight' as Tool, icon: Highlighter, label: t('screenshotEditor.tools.highlight') },
    { key: 'mosaic' as Tool, icon: Grid3x3, label: t('screenshotEditor.tools.mosaic') },
    { key: 'step' as Tool, icon: null, label: t('screenshotEditor.tools.step') },
  ]);

  const stickerOptions = SCREENSHOT_STICKERS;

  /** 像素化底图缓存：随原图与块大小变化重建 */
  let mosaicCache: HTMLCanvasElement | null = null;
  let mosaicCacheKey = '';

  function invalidateMosaicCache() {
    mosaicCache = null;
    mosaicCacheKey = '';
  }

  watch(editImage, () => invalidateMosaicCache());

  function getMosaicCache(blockSize: number): HTMLCanvasElement | null {
    if (!editImage.value)
      return null;
    const key = `${imgW.value}x${imgH.value}:${blockSize}`;
    if (!mosaicCache || mosaicCacheKey !== key) {
      mosaicCache = buildMosaicCache(editImage.value, blockSize);
      mosaicCacheKey = key;
    }
    return mosaicCache;
  }

  /** 重置全部标注状态（加载新图时调用） */
  function resetShapes() {
    shapes.value = [];
    undoStack.value = [];
    redoStack.value = [];
    stepCounter.value = 0;
    isDrawing.value = false;
    currentShape.value = null;
    selectedShapeIndex.value = -1;
    invalidateMosaicCache();
  }

  function pushUndo() {
    undoStack.value.push(shapes.value.map(s => ({ ...s, points: s.points ? [...s.points] : undefined })));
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
    selectedShapeIndex.value = -1;
    syncStepCounter();
  }

  function redo() {
    if (!redoStack.value.length)
      return;
    undoStack.value.push([...shapes.value]);
    shapes.value = redoStack.value.pop()!;
    selectedShapeIndex.value = -1;
    syncStepCounter();
  }

  function clearAll() {
    if (!shapes.value.length)
      return;
    pushUndo();
    shapes.value = [];
    stepCounter.value = 0;
    selectedShapeIndex.value = -1;
  }

  /**
   * 在标注层绘制单个图形（橡皮需 destination-out，由调用方处理）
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
      case 'arrow':
        drawArrow(
          ctx,
          shape.x,
          shape.y,
          shape.x2 ?? shape.x,
          shape.y2 ?? shape.y,
          shape.lineWidth,
          shape.arrowStyle ?? 'tapered',
          compensate,
        );
        break;
      case 'line':
        ctx.beginPath();
        ctx.moveTo(shape.x, shape.y);
        ctx.lineTo(shape.x2 ?? shape.x, shape.y2 ?? shape.y);
        ctx.stroke();
        break;
      case 'pen':
        if (shape.points?.length)
          strokePoints(ctx, shape.points, shape.lineWidth * compensate);
        break;
      case 'eraser':
        // 调用方应先设 destination-out；此处只画轨迹
        if (shape.points?.length)
          strokePoints(ctx, shape.points, Math.max(8, shape.lineWidth * compensate * 4));
        break;
      case 'text': {
        const fs = (shape.fontSize ?? 16) * compensate;
        if (shape.text) {
          ctx.font = `${fs}px -apple-system, system-ui, sans-serif`;
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(shape.text, shape.x, shape.y);
        }
        break;
      }
      case 'sticker': {
        const emoji = shape.sticker || shape.text;
        if (!emoji)
          break;
        const fs = (shape.fontSize ?? DEFAULT_STICKER_SIZE) * compensate;
        ctx.font = `${fs}px "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(emoji, shape.x, shape.y);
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
        // 兼容旧矩形马赛克：无 points 时按矩形刷
        const block = Math.max(8, shape.lineWidth * 3);
        const cache = getMosaicCache(block);
        if (!cache)
          break;
        if (shape.points && shape.points.length > 0) {
          drawMosaicStroke(ctx, cache, shape.points, Math.max(12, shape.lineWidth * compensate * 6));
        }
        else {
          const x1 = Math.min(shape.x, shape.x2 ?? shape.x);
          const y1 = Math.min(shape.y, shape.y2 ?? shape.y);
          const x2 = Math.max(shape.x, shape.x2 ?? shape.x);
          const y2 = Math.max(shape.y, shape.y2 ?? shape.y);
          ctx.save();
          ctx.beginPath();
          ctx.rect(x1, y1, x2 - x1, y2 - y1);
          ctx.clip();
          ctx.drawImage(cache, 0, 0);
          ctx.restore();
        }
        break;
      }
    }
    ctx.restore();
  }

  /** 将标注按序绘到层上（橡皮打孔） */
  function paintShapesToContext(ctx: CanvasRenderingContext2D, list: DrawShape[], compensate: number): void {
    for (const shape of list) {
      if (shape.type === 'crop' || shape.type === 'select')
        continue;
      if (shape.type === 'eraser') {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        drawShape(ctx, shape, compensate);
        ctx.restore();
      }
      else {
        drawShape(ctx, shape, compensate);
      }
    }
  }

  /** 异步编码标注图片，避免 toDataURL 同步 PNG 编码阻塞交互。 */
  async function exportImageBlob(patches: TranslatePatch[] = []): Promise<Blob> {
    if (!editImage.value)
      throw new Error('No image to export');
    const c = document.createElement('canvas');
    c.width = imgW.value;
    c.height = imgH.value;
    const ctx = c.getContext('2d');
    if (!ctx)
      throw new Error('Canvas 2d context unavailable');
    ctx.drawImage(editImage.value, 0, 0);
    const layer = document.createElement('canvas');
    layer.width = imgW.value;
    layer.height = imgH.value;
    const lctx = layer.getContext('2d');
    if (!lctx)
      throw new Error('Annotation layer context unavailable');
    const exportCompensate = dpr.value;
    paintShapesToContext(lctx, shapes.value, exportCompensate);
    ctx.drawImage(layer, 0, 0);
    if (patches.length)
      drawTranslatePatches(ctx, patches, exportCompensate);
    return new Promise<Blob>((resolve, reject) => {
      try {
        c.toBlob((blob) => {
          if (blob && blob.size > 0)
            resolve(blob);
          else reject(new Error('Image encoding failed (canvas may be tainted)'));
        }, 'image/png');
      }
      catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  return {
    currentTool,
    currentColor,
    currentLineWidth,
    currentFontSize,
    currentArrowStyle,
    currentSticker,
    currentStickerSize,
    lineWidthOptions,
    arrowStyleOptions,
    stickerOptions,
    shapes,
    undoStack,
    redoStack,
    isDrawing,
    currentShape,
    stepCounter,
    selectedShapeIndex,
    tools,
    resetShapes,
    pushUndo,
    undo,
    redo,
    clearAll,
    drawShape,
    paintShapesToContext,
    exportImageBlob,
  };
}
