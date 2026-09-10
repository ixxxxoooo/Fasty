// @author ixxxxoooo
// 截图编辑器 — Canvas 绑定、视图变换与鼠标交互

import type { Ref } from 'vue';
import type { DrawShape, Tool } from '../types';
import { computed, nextTick, onUnmounted, reactive, ref } from 'vue';

export interface ShapesApi {
  currentTool: Ref<Tool>
  currentColor: Ref<string>
  currentLineWidth: Ref<number>
  currentFontSize: Ref<number>
  shapes: Ref<DrawShape[]>
  isDrawing: Ref<boolean>
  currentShape: Ref<DrawShape | null>
  stepCounter: Ref<number>
  pushUndo: () => void
  drawShape: (ctx: CanvasRenderingContext2D, shape: DrawShape, compensate?: number) => void
}

export interface UseScreenshotCanvasOptions {
  shapesApi: ShapesApi
  editImage: Ref<HTMLImageElement | null>
  imgW: Ref<number>
  imgH: Ref<number>
  dpr: Ref<number>
}

/**
 * Canvas composable
 * 负责画布渲染、坐标转换、缩放平移、鼠标绘制交互
 */
export function useScreenshotCanvas(options: UseScreenshotCanvasOptions) {
  const { shapesApi, editImage, imgW, imgH, dpr } = options;
  const {
    currentTool,
    currentColor,
    currentLineWidth,
    currentFontSize,
    shapes,
    isDrawing,
    currentShape,
    stepCounter,
    pushUndo,
    drawShape,
  } = shapesApi;

  const canvasRef = ref<HTMLCanvasElement | null>(null);
  const wrapRef = ref<HTMLDivElement | null>(null);

  const baseW = computed(() => (imgW.value > 0 ? imgW.value / dpr.value : 0));
  const baseH = computed(() => (imgH.value > 0 ? imgH.value / dpr.value : 0));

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
  const displayW = computed(() => Math.round(baseW.value * fitScale.value * view.scale));
  const displayH = computed(() => Math.round(baseH.value * fitScale.value * view.scale));

  const textInputRef = ref<HTMLInputElement | null>(null);
  const textInputVisible = ref(false);
  const textInputX = ref(0);
  const textInputY = ref(0);
  const textInputValue = ref('');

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
    const padding = 20;
    const cw = Math.max(10, wrapRef.value.clientWidth - padding);
    const ch = Math.max(10, wrapRef.value.clientHeight - padding);
    const scale = Math.min(cw / baseW.value, ch / baseH.value, 1);
    fitScale.value = Math.max(0.01, scale);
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

  /** 尺寸不变时复用像素缓冲，避免每次鼠标移动重建整张画布。 */
  function paintCanvas(): void {
    const canvas = canvasRef.value;
    if (!canvas || !editImage.value || displayW.value <= 0 || displayH.value <= 0)
      return;

    const w = displayW.value;
    const h = displayH.value;
    const ratio = dpr.value;

    const pixelW = Math.round(w * ratio);
    const pixelH = Math.round(h * ratio);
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
    ctx.save();
    ctx.scale(renderScaleX, renderScaleY);
    const compensate = 1 / Math.min(renderScaleX, renderScaleY);
    for (const shape of shapes.value) drawShape(ctx, shape, compensate);
    if (currentShape.value)
      drawShape(ctx, currentShape.value, compensate);
    ctx.restore();
  }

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

  /** 窗口 resize 时重算 fitScale，保持 view.scale/offset 不变 */
  function onWindowResize() {
    initFitScale();
    nextTick(() => redrawCanvas());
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
  };
}
