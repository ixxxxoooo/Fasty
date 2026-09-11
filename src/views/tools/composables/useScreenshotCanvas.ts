// @author ixxxxoooo
// 截图编辑器 — Canvas 绑定、视图变换、鼠标交互与选中图形变换

import type { Ref } from 'vue';
import type { DrawShape, ResizeHandle, Tool } from '../types';
import { computed, nextTick, onUnmounted, reactive, ref } from 'vue';

export interface ShapesApi {
  currentTool: Ref<Tool>
  currentColor: Ref<string>
  currentLineWidth: Ref<number>
  currentFontSize: Ref<number>
  currentFill: Ref<string>
  currentFillAlpha: Ref<number>
  currentArrowSize: Ref<number>
  currentFontFamily: Ref<string>
  currentTextBackground: Ref<string>
  currentHighlightAlpha: Ref<number>
  currentMosaicMode: Ref<'block' | 'blur'>
  currentMosaicBlockSize: Ref<number>
  shapes: Ref<DrawShape[]>
  isDrawing: Ref<boolean>
  currentShape: Ref<DrawShape | null>
  stepCounter: Ref<number>
  selectedId: Ref<number | null>
  selectedShape: Ref<DrawShape | null>
  pushUndo: () => void
  drawShape: (ctx: CanvasRenderingContext2D, shape: DrawShape, compensate?: number) => void
  nextShapeId: () => number
  selectShapeAt: (px: number, py: number, tolerance: number) => boolean
  moveSelected: (dx: number, dy: number) => void
  resizeSelected: (handle: ResizeHandle, dx: number, dy: number, minSize: number) => void
}

export interface UseScreenshotCanvasOptions {
  shapesApi: ShapesApi
  editImage: Ref<HTMLImageElement | null>
  imgW: Ref<number>
  imgH: Ref<number>
  dpr: Ref<number>
}

const HANDLE_PX = 10;
const SELECT_COLOR = '#4dc3ff';

/**
 * Canvas composable
 * 负责画布渲染、坐标转换、缩放平移、鼠标绘制交互与选中变换
 */
export function useScreenshotCanvas(options: UseScreenshotCanvasOptions) {
  const { shapesApi, editImage, imgW, imgH, dpr } = options;
  const {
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
    shapes,
    isDrawing,
    currentShape,
    stepCounter,
    selectedShape,
    pushUndo,
    drawShape,
    nextShapeId,
    selectShapeAt,
    moveSelected,
    resizeSelected,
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

  /** 选择模式下光标是否落在图形上（用于关闭原生拖窗） */
  const selectOverShape = ref(false);
  const isManipulating = ref(false);
  const manipHandle = ref<ResizeHandle | null>(null);
  let manipLastX = 0;
  let manipLastY = 0;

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
    if (currentTool.value === 'select' && selectedShape.value)
      drawSelectionOverlay(ctx, selectedShape.value, compensate);
    ctx.restore();
  }

  /** 选中图形包围盒 + 8 手柄 */
  function drawSelectionOverlay(ctx: CanvasRenderingContext2D, shape: DrawShape, compensate: number): void {
    const b = boundsOf(shape);
    const x = b.x;
    const y = b.y;
    const w = b.w;
    const h = b.h;
    ctx.strokeStyle = SELECT_COLOR;
    ctx.lineWidth = 1 * compensate;
    ctx.setLineDash([4 * compensate, 3 * compensate]);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);

    const hs = HANDLE_PX * compensate;
    const points = [
      { x, y },
      { x: x + w / 2, y },
      { x: x + w, y },
      { x: x + w, y: y + h / 2 },
      { x: x + w, y: y + h },
      { x: x + w / 2, y: y + h },
      { x, y: y + h },
      { x, y: y + h / 2 },
    ];
    ctx.fillStyle = '#ffffff';
    for (const p of points) {
      ctx.fillRect(p.x - hs / 2, p.y - hs / 2, hs, hs);
      ctx.strokeRect(p.x - hs / 2, p.y - hs / 2, hs, hs);
    }
  }

  function boundsOf(shape: DrawShape): { x: number, y: number, w: number, h: number } {
    const pad = 4;
    if (shape.type === 'text') {
      const fs = shape.fontSize ?? 16;
      const tw = (shape.text?.length ?? 1) * fs * 0.6;
      return { x: shape.x - 2, y: shape.y - fs, w: tw + 4, h: fs + 6 };
    }
    if (shape.type === 'step') {
      const r = Math.max(12, shape.lineWidth * 4) + 4;
      return { x: shape.x - r, y: shape.y - r, w: r * 2, h: r * 2 };
    }
    const x1 = Math.min(shape.x, shape.x2 ?? shape.x) - pad;
    const y1 = Math.min(shape.y, shape.y2 ?? shape.y) - pad;
    const x2 = Math.max(shape.x, shape.x2 ?? shape.x) + pad;
    const y2 = Math.max(shape.y, shape.y2 ?? shape.y) + pad;
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }

  /** 命中包围盒手柄（图像像素） */
  function hitHandle(
    b: { x: number, y: number, w: number, h: number },
    px: number,
    py: number,
    tol: number,
  ): ResizeHandle | null {
    const pts: [ResizeHandle, number, number][] = [
      ['nw', b.x, b.y],
      ['n', b.x + b.w / 2, b.y],
      ['ne', b.x + b.w, b.y],
      ['e', b.x + b.w, b.y + b.h / 2],
      ['se', b.x + b.w, b.y + b.h],
      ['s', b.x + b.w / 2, b.y + b.h],
      ['sw', b.x, b.y + b.h],
      ['w', b.x, b.y + b.h / 2],
    ];
    for (const [h, hx, hy] of pts) {
      if (Math.abs(px - hx) <= tol && Math.abs(py - hy) <= tol)
        return h;
    }
    return null;
  }

  /** 选择模式光标形状 */
  function selectCursor(): string | null {
    if (!selectedShape.value)
      return null;
    const tol = Math.max(6, currentLineWidth.value) * Math.max(1, view.scale * fitScale.value);
    const b = boundsOf(selectedShape.value);
    const c = cursorPos.value;
    const handle = hitHandle(b, c.x, c.y, tol * 2);
    const map: Record<string, string> = {
      nw: 'nwse-resize',
      se: 'nwse-resize',
      ne: 'nesw-resize',
      sw: 'nesw-resize',
      n: 'ns-resize',
      s: 'ns-resize',
      e: 'ew-resize',
      w: 'ew-resize',
    };
    return handle ? map[handle] : null;
  }

  const cursorPos = ref({ x: 0, y: 0 });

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

  function baseShape(tool: Tool, x: number, y: number): DrawShape {
    const common = {
      id: nextShapeId(),
      x,
      y,
      color: currentColor.value,
      lineWidth: currentLineWidth.value,
    };
    if (tool === 'text') {
      return {
        ...common,
        type: 'text',
        fontSize: currentFontSize.value,
        fontFamily: currentFontFamily.value,
        textBackground: currentTextBackground.value,
      };
    }
    if (tool === 'step') {
      return { ...common, type: 'step', stepNumber: stepCounter.value };
    }
    if (tool === 'rect' || tool === 'circle') {
      return {
        ...common,
        type: tool,
        x2: x,
        y2: y,
        fill: currentFill.value || undefined,
        fillAlpha: currentFillAlpha.value,
      };
    }
    if (tool === 'arrow') {
      return { ...common, type: 'arrow', x2: x, y2: y, arrowSize: currentArrowSize.value };
    }
    if (tool === 'highlight') {
      return { ...common, type: 'highlight', x2: x, y2: y, highlightAlpha: currentHighlightAlpha.value };
    }
    if (tool === 'mosaic') {
      return {
        ...common,
        type: 'mosaic',
        x2: x,
        y2: y,
        mosaicMode: currentMosaicMode.value,
        mosaicBlockSize: currentMosaicBlockSize.value,
      };
    }
    return { ...common, type: tool, x2: x, y2: y };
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

    if (currentTool.value === 'select') {
      // 命中图形 → 选中并开始移动/缩放；未命中 → 交给原生拖窗
      const tol = Math.max(6, currentLineWidth.value);
      const hit = selectShapeAt(pos.x, pos.y, tol);
      selectOverShape.value = hit;
      if (hit) {
        canvasRef.value?.setPointerCapture(e.pointerId);
        e.preventDefault();
        isManipulating.value = true;
        manipHandle.value = null;
        const b = boundsOf(selectedShape.value!);
        manipHandle.value = hitHandle(b, pos.x, pos.y, Math.max(10, currentLineWidth.value) * 2);
        manipLastX = pos.x;
        manipLastY = pos.y;
      }
      return;
    }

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
      shapes.value.push(baseShape('step', pos.x, pos.y));
      redrawCanvas();
      return;
    }
    isDrawing.value = true;
    currentShape.value
      = currentTool.value === 'pen'
        ? {
            ...baseShape('pen', pos.x, pos.y),
            points: [{ x: pos.x, y: pos.y }],
          }
        : baseShape(currentTool.value, pos.x, pos.y);
  }

  function onMouseMove(e: MouseEvent) {
    cursorPos.value = screenToImg(e.clientX, e.clientY);
    if (isPanning.value) {
      view.offsetX = panOriginX + (e.clientX - panStartX);
      view.offsetY = panOriginY + (e.clientY - panStartY);
      return;
    }
    if (isManipulating.value && selectedShape.value) {
      const pos = screenToImg(e.clientX, e.clientY);
      const dx = pos.x - manipLastX;
      const dy = pos.y - manipLastY;
      manipLastX = pos.x;
      manipLastY = pos.y;
      if (manipHandle.value)
        resizeSelected(manipHandle.value, dx, dy, 2);
      else moveSelected(dx, dy);
      redrawCanvas();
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
    if (isManipulating.value) {
      isManipulating.value = false;
      manipHandle.value = null;
      selectOverShape.value = false;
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
      ...baseShape('text', pos.x, pos.y),
      text: textInputValue.value,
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
    selectOverShape,
    isManipulating,
    selectCursor,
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
