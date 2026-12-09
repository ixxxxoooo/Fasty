// @author ixxxxoooo
// 截图编辑器 — Canvas 绑定、视图变换与鼠标交互

import type { Ref } from 'vue';
import type { TranslatePatch } from '../screenshotTranslateUtils';
import type { ArrowStyle, DrawShape, Tool } from '../types';
import { computed, nextTick, onUnmounted, reactive, ref } from 'vue';
import { normalizeCropRect } from '../screenshotCropUtils';
import { hitTestSticker, hitTestText, measureStickerBounds, measureTextBounds } from '../screenshotDrawUtils';
import { drawTranslatePatches } from '../screenshotTranslateUtils';
import {
  clampUserScale,
  computeBaseSize,
  computeDisplaySize,
  computeFitScale,
  computePixelSize,
  sanitizeDpr,
} from '../screenshotViewMetrics';
import { DEFAULT_STICKER_SIZE } from '../types';

export interface ShapesApi {
  currentTool: Ref<Tool>
  currentColor: Ref<string>
  currentLineWidth: Ref<number>
  currentFontSize: Ref<number>
  currentArrowStyle: Ref<ArrowStyle>
  currentSticker: Ref<string>
  currentStickerSize: Ref<number>
  shapes: Ref<DrawShape[]>
  isDrawing: Ref<boolean>
  currentShape: Ref<DrawShape | null>
  stepCounter: Ref<number>
  selectedShapeIndex: Ref<number>
  pushUndo: () => void
  drawShape: (ctx: CanvasRenderingContext2D, shape: DrawShape, compensate?: number) => void
  paintShapesToContext: (ctx: CanvasRenderingContext2D, list: DrawShape[], compensate: number) => void
}

export interface UseScreenshotCanvasOptions {
  shapesApi: ShapesApi
  editImage: Ref<HTMLImageElement | null>
  imgW: Ref<number>
  imgH: Ref<number>
  dpr: Ref<number>
  /** 微信风格译文覆盖块（绘入画布，复制/钉图一并带走） */
  translatePatches?: Ref<TranslatePatch[]>
  /** 裁剪确认：原图像素矩形 */
  onCropConfirm?: (rect: { x: number, y: number, width: number, height: number }) => void | Promise<void>
}

type DragMode = 'none' | 'move-text' | 'resize-text' | 'move-sticker' | 'resize-sticker';

/**
 * Canvas composable
 * 负责画布渲染、坐标转换、缩放平移、鼠标绘制交互
 */
export function useScreenshotCanvas(options: UseScreenshotCanvasOptions) {
  const { shapesApi, editImage, imgW, imgH, dpr, translatePatches, onCropConfirm } = options;
  const {
    currentTool,
    currentColor,
    currentLineWidth,
    currentFontSize,
    currentArrowStyle,
    currentSticker,
    currentStickerSize,
    shapes,
    isDrawing,
    currentShape,
    stepCounter,
    selectedShapeIndex,
    pushUndo,
    paintShapesToContext,
  } = shapesApi;

  const canvasRef = ref<HTMLCanvasElement | null>(null);
  const wrapRef = ref<HTMLDivElement | null>(null);

  const baseSize = computed(() => computeBaseSize(imgW.value, imgH.value, dpr.value));
  const baseW = computed(() => baseSize.value.width);
  const baseH = computed(() => baseSize.value.height);

  /** 视图变换：scale 为用户缩放倍率，offset 为平移偏移 */
  const view = reactive({ offsetX: 0, offsetY: 0, scale: 1 });
  /** 适配比例 — 将原图缩放到适合容器 */
  const fitScale = ref(1);

  const spaceDown = ref(false);
  const isPanning = ref(false);
  let panStartX = 0;
  let panStartY = 0;
  let panOriginX = 0;
  let panOriginY = 0;

  const zoomPercent = computed(() => Math.round(view.scale * fitScale.value * 100));
  const displaySize = computed(() => computeDisplaySize(baseSize.value, fitScale.value, view.scale));
  const displayW = computed(() => displaySize.value.width);
  const displayH = computed(() => displaySize.value.height);

  const textInputRef = ref<HTMLInputElement | null>(null);
  const textInputVisible = ref(false);
  const textInputX = ref(0);
  const textInputY = ref(0);
  const textInputValue = ref('');

  let dragMode: DragMode = 'none';
  let dragStartImg = { x: 0, y: 0 };
  let dragOrigin = { x: 0, y: 0, fontSize: 16 };
  let didPushUndoForDrag = false;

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

  /** 计算初始/响应式适配比例 */
  function initFitScale() {
    if (!wrapRef.value || !editImage.value || baseW.value <= 0 || baseH.value <= 0)
      return;
    fitScale.value = computeFitScale(baseSize.value, {
      width: wrapRef.value.clientWidth,
      height: wrapRef.value.clientHeight,
    });
  }

  let pendingPaint = 0;
  /** 合并同一帧中的鼠标、缩放及 ResizeObserver 更新。 */
  function redrawCanvas(): void {
    if (pendingPaint)
      return;
    pendingPaint = requestAnimationFrame(() => {
      pendingPaint = 0;
      paintCanvas();
    });
  }

  function flushCanvas(): void {
    cancelAnimationFrame(pendingPaint);
    pendingPaint = 0;
    paintCanvas();
  }

  onUnmounted(() => cancelAnimationFrame(pendingPaint));

  function drawTextSelection(ctx: CanvasRenderingContext2D, shape: DrawShape, compensate: number): void {
    const b
      = shape.type === 'sticker' ? measureStickerBounds(shape, compensate) : measureTextBounds(ctx, shape, compensate);
    ctx.save();
    ctx.strokeStyle = '#007aff';
    ctx.lineWidth = Math.max(1, 1 * compensate);
    ctx.setLineDash([4 * compensate, 3 * compensate]);
    ctx.strokeRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4);
    ctx.setLineDash([]);
    // 右下角缩放把手
    const hs = Math.max(6, 6 * compensate);
    ctx.fillStyle = '#007aff';
    ctx.fillRect(b.x + b.w - hs / 2, b.y + b.h - hs / 2, hs, hs);
    ctx.restore();
  }

  function hitResizeHandle(ctx: CanvasRenderingContext2D, shape: DrawShape, px: number, py: number): boolean {
    const b = shape.type === 'sticker' ? measureStickerBounds(shape, 1) : measureTextBounds(ctx, shape, 1);
    const hs = 10;
    return px >= b.x + b.w - hs && px <= b.x + b.w + hs && py >= b.y + b.h - hs && py <= b.y + b.h + hs;
  }

  let layerCanvas: HTMLCanvasElement | null = null;

  /** 尺寸不变时复用像素缓冲，避免每次鼠标移动重建整张画布。 */
  function paintCanvas(): void {
    const canvas = canvasRef.value;
    if (!canvas || !editImage.value || displayW.value <= 0 || displayH.value <= 0)
      return;

    const w = displayW.value;
    const h = displayH.value;
    const ratio = sanitizeDpr(dpr.value);

    const { width: pixelW, height: pixelH } = computePixelSize({ width: w, height: h }, ratio);
    if (canvas.width !== pixelW)
      canvas.width = pixelW;
    if (canvas.height !== pixelH)
      canvas.height = pixelH;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx)
      return;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(editImage.value, 0, 0, w, h);

    const renderScaleX = w / imgW.value;
    const renderScaleY = h / imgH.value;
    const compensate = 1 / Math.min(renderScaleX, renderScaleY);
    // 裁剪预览不当作标注层绘制
    const list
      = currentShape.value && currentShape.value.type !== 'crop' ? [...shapes.value, currentShape.value] : shapes.value;

    if (!layerCanvas)
      layerCanvas = document.createElement('canvas');
    if (layerCanvas.width !== pixelW)
      layerCanvas.width = pixelW;
    if (layerCanvas.height !== pixelH)
      layerCanvas.height = pixelH;
    const lctx = layerCanvas.getContext('2d');
    if (lctx) {
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.clearRect(0, 0, pixelW, pixelH);
      lctx.setTransform(ratio * renderScaleX, 0, 0, ratio * renderScaleY, 0, 0);
      paintShapesToContext(lctx, list, compensate);
      ctx.drawImage(layerCanvas, 0, 0, w, h);
    }
    else {
      // jsdom 等无离屏 2d 时降级直绘（橡皮打孔不可用）
      ctx.save();
      ctx.scale(renderScaleX, renderScaleY);
      paintShapesToContext(ctx, list, compensate);
      ctx.restore();
    }

    ctx.save();
    ctx.scale(renderScaleX, renderScaleY);
    const patches = translatePatches?.value ?? [];
    if (patches.length)
      drawTranslatePatches(ctx, patches, compensate);
    const sel = selectedShapeIndex.value;
    if (sel >= 0 && (shapes.value[sel]?.type === 'text' || shapes.value[sel]?.type === 'sticker'))
      drawTextSelection(ctx, shapes.value[sel], compensate);
    // 裁剪选区：压暗外部 + 白边
    if (currentShape.value?.type === 'crop') {
      const crop = normalizeCropRect(
        currentShape.value.x,
        currentShape.value.y,
        currentShape.value.x2 ?? currentShape.value.x,
        currentShape.value.y2 ?? currentShape.value.y,
        imgW.value,
        imgH.value,
      );
      const rx = crop?.x ?? Math.min(currentShape.value.x, currentShape.value.x2 ?? currentShape.value.x);
      const ry = crop?.y ?? Math.min(currentShape.value.y, currentShape.value.y2 ?? currentShape.value.y);
      const rw = crop?.width ?? Math.abs((currentShape.value.x2 ?? currentShape.value.x) - currentShape.value.x);
      const rh = crop?.height ?? Math.abs((currentShape.value.y2 ?? currentShape.value.y) - currentShape.value.y);
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.rect(0, 0, imgW.value, imgH.value);
      ctx.rect(rx, ry, rw, rh);
      ctx.fill('evenodd');
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = Math.max(1, 1 * compensate);
      ctx.setLineDash([6 * compensate, 4 * compensate]);
      ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(0, rw - 1), Math.max(0, rh - 1));
      ctx.restore();
    }
    ctx.restore();
  }

  function setZoom(s: number) {
    view.scale = clampUserScale(s);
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

  /** 窗口 resize 时重算 fitScale，保持 view.scale/offset 不变 */
  function onWindowResize() {
    initFitScale();
    nextTick(() => redrawCanvas());
  }

  function findEditableAt(pos: { x: number, y: number }): number {
    const canvas = canvasRef.value;
    const ctx = canvas?.getContext('2d');
    if (!ctx)
      return -1;
    for (let i = shapes.value.length - 1; i >= 0; i--) {
      const s = shapes.value[i];
      if (s.type === 'text' && hitTestText(ctx, s, pos.x, pos.y))
        return i;
      if (s.type === 'sticker' && hitTestSticker(s, pos.x, pos.y))
        return i;
    }
    return -1;
  }

  function startStroke(pos: { x: number, y: number }, type: Tool) {
    isDrawing.value = true;
    selectedShapeIndex.value = -1;
    currentShape.value = {
      type,
      x: pos.x,
      y: pos.y,
      color: currentColor.value,
      lineWidth: currentLineWidth.value,
      points: [{ x: pos.x, y: pos.y }],
      arrowStyle: currentArrowStyle.value,
      fontSize: currentFontSize.value,
    };
  }

  function onMouseDown(e: PointerEvent) {
    if (e.button !== 0 && e.button !== 1)
      return;
    if (spaceDown.value || e.button === 1 || currentTool.value !== 'select') {
      canvasRef.value?.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
    if (spaceDown.value || e.button === 1) {
      isPanning.value = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      panOriginX = view.offsetX;
      panOriginY = view.offsetY;
      return;
    }

    const pos = screenToImg(e.clientX, e.clientY);
    const tool = currentTool.value;

    // 选择 / 文字 / 表情：可点选已有文字或贴纸并拖动/缩放
    if (tool === 'select' || tool === 'text' || tool === 'sticker') {
      const canvasEl = canvasRef.value;
      const ctx = canvasEl?.getContext('2d');
      const idx = findEditableAt(pos);
      if (idx >= 0 && ctx) {
        canvasRef.value?.setPointerCapture(e.pointerId);
        e.preventDefault();
        selectedShapeIndex.value = idx;
        const shape = shapes.value[idx];
        dragStartImg = pos;
        dragOrigin = {
          x: shape.x,
          y: shape.y,
          fontSize: shape.fontSize ?? (shape.type === 'sticker' ? DEFAULT_STICKER_SIZE : 16),
        };
        didPushUndoForDrag = false;
        const resizing = hitResizeHandle(ctx, shape, pos.x, pos.y);
        if (shape.type === 'sticker')
          dragMode = resizing ? 'resize-sticker' : 'move-sticker';
        else dragMode = resizing ? 'resize-text' : 'move-text';
        redrawCanvas();
        return;
      }
      if (tool === 'select') {
        selectedShapeIndex.value = -1;
        redrawCanvas();
        return;
      }
    }

    if (tool === 'text') {
      const canvasEl = canvasRef.value!;
      const rect = canvasEl.getBoundingClientRect();
      textInputX.value = e.clientX - rect.left;
      textInputY.value = e.clientY - rect.top;
      textInputVisible.value = true;
      textInputValue.value = '';
      selectedShapeIndex.value = -1;
      nextTick(() => textInputRef.value?.focus());
      return;
    }
    if (tool === 'sticker') {
      pushUndo();
      shapes.value.push({
        type: 'sticker',
        x: pos.x,
        y: pos.y,
        color: currentColor.value,
        lineWidth: currentLineWidth.value,
        sticker: currentSticker.value,
        fontSize: currentStickerSize.value,
      });
      selectedShapeIndex.value = shapes.value.length - 1;
      redrawCanvas();
      return;
    }
    if (tool === 'step') {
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

    // 画笔 / 橡皮 / 马赛克：轨迹笔刷
    if (tool === 'pen' || tool === 'eraser' || tool === 'mosaic') {
      startStroke(pos, tool);
      redrawCanvas();
      return;
    }

    isDrawing.value = true;
    selectedShapeIndex.value = -1;
    currentShape.value = {
      type: tool,
      x: pos.x,
      y: pos.y,
      x2: pos.x,
      y2: pos.y,
      color: currentColor.value,
      lineWidth: currentLineWidth.value,
      fontSize: currentFontSize.value,
      arrowStyle: currentArrowStyle.value,
    };
  }

  function onMouseMove(e: MouseEvent) {
    if (isPanning.value) {
      view.offsetX = panOriginX + (e.clientX - panStartX);
      view.offsetY = panOriginY + (e.clientY - panStartY);
      return;
    }

    if (dragMode !== 'none' && selectedShapeIndex.value >= 0) {
      const shape = shapes.value[selectedShapeIndex.value];
      if (!shape || (shape.type !== 'text' && shape.type !== 'sticker'))
        return;
      if (!didPushUndoForDrag) {
        pushUndo();
        didPushUndoForDrag = true;
      }
      const pos = screenToImg(e.clientX, e.clientY);
      if (dragMode === 'move-text' || dragMode === 'move-sticker') {
        shape.x = dragOrigin.x + (pos.x - dragStartImg.x);
        shape.y = dragOrigin.y + (pos.y - dragStartImg.y);
      }
      else {
        const dy = pos.y - dragStartImg.y;
        const minSize = shape.type === 'sticker' ? 20 : 10;
        const maxSize = shape.type === 'sticker' ? 160 : 120;
        shape.fontSize = Math.max(minSize, Math.min(maxSize, dragOrigin.fontSize + dy * 0.2));
      }
      shapes.value = [...shapes.value];
      redrawCanvas();
      return;
    }

    if (!isDrawing.value || !currentShape.value)
      return;
    const pos = screenToImg(e.clientX, e.clientY);
    if (
      currentTool.value === 'pen'
      || currentTool.value === 'eraser'
      || currentTool.value === 'mosaic'
      || currentShape.value.points
    ) {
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
    if (dragMode !== 'none') {
      dragMode = 'none';
      didPushUndoForDrag = false;
      return;
    }
    if (!isDrawing.value || !currentShape.value)
      return;

    // 裁剪：松开即确认选区（不写入标注栈）
    if (currentShape.value.type === 'crop') {
      isDrawing.value = false;
      const draft = currentShape.value;
      currentShape.value = null;
      const rect = normalizeCropRect(
        draft.x,
        draft.y,
        draft.x2 ?? draft.x,
        draft.y2 ?? draft.y,
        imgW.value,
        imgH.value,
      );
      redrawCanvas();
      if (rect && onCropConfirm)
        void Promise.resolve(onCropConfirm(rect));
      return;
    }

    isDrawing.value = false;
    pushUndo();
    shapes.value.push(currentShape.value);
    currentShape.value = null;
    redrawCanvas();
  }

  /** 取消进行中的裁剪框选 */
  function cancelCropDraft(): boolean {
    if (currentShape.value?.type !== 'crop' && !(isDrawing.value && currentTool.value === 'crop'))
      return false;
    isDrawing.value = false;
    currentShape.value = null;
    redrawCanvas();
    return true;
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
    selectedShapeIndex.value = shapes.value.length - 1;
    textInputVisible.value = false;
    textInputValue.value = '';
    redrawCanvas();
  }

  return {
    canvasRef,
    wrapRef,
    view,
    fitScale,
    spaceDown,
    isPanning,
    zoomPercent,
    displayW,
    displayH,
    textInputRef,
    textInputVisible,
    textInputX,
    textInputY,
    textInputValue,
    initFitScale,
    redrawCanvas,
    flushCanvas,
    setZoom,
    resetZoom,
    onCanvasWheel,
    onWindowResize,
    onMouseDown,
    onMouseMove,
    onMouseUp,
    confirmText,
    cancelCropDraft,
  };
}
