// @author ixxxxoooo
// 截图覆盖层 — 图片加载、Canvas 暗化抠图渲染、放大镜、键盘与确认/取消

import type { Ref } from 'vue';
import type { Rect, WindowFrame } from '../utils/captureUtils';
import type { useCaptureSelection } from './useCaptureSelection';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePreparedWindow } from '@/composables/usePreparedWindow';
import { logger } from '@/utils/logger';
import { clamp } from '../utils/captureUtils';

type SelectionApi = ReturnType<typeof useCaptureSelection>;

export interface UseCaptureOverlayOptions {
  selection: SelectionApi
  canvasRef: Ref<HTMLCanvasElement | null>
  magnifierRef: Ref<HTMLCanvasElement | null>
  infoRef: Ref<HTMLDivElement | null>
  imgW: Ref<number>
  imgH: Ref<number>
  scaleFactor: Ref<number>
  displayId: Ref<number>
  frames: Ref<WindowFrame[]>
  capturePath: Ref<string>
  mode: Ref<'area' | 'window'>
}

const DIM_ALPHA = 0.4;
const SELECTION_BORDER = '#4dc3ff';
const HANDLE_SIZE_PX = 7;
const MAGNIFIER_SIZE = 200;
const MAGNIFIER_ZOOM = 4;

export function useCaptureOverlay(options: UseCaptureOverlayOptions) {
  const { selection, canvasRef, magnifierRef, infoRef, imgW, imgH, scaleFactor, displayId, frames, capturePath, mode }
    = options;
  const { t } = useI18n();
  const presentation = usePreparedWindow();

  const image = ref<HTMLImageElement | null>(null);
  const showCrosshair = ref(true);
  const showMagnifier = ref(true);
  const showSnapLines = ref(true);
  const confirmHint = ref('');
  const isConfirming = ref(false);

  const cleanups: (() => void)[] = [];

  function screenToImage(clientX: number, clientY: number): { x: number, y: number } {
    const canvas = canvasRef.value;
    if (!canvas)
      return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * imgW.value,
      y: ((clientY - rect.top) / rect.height) * imgH.value,
    };
  }

  function drawOverlay(): void {
    const canvas = canvasRef.value;
    const img = image.value;
    if (!canvas || !img || imgW.value <= 0 || imgH.value <= 0)
      return;

    const ctx = canvas.getContext('2d');
    if (!ctx)
      return;

    // 画布物理像素 = 图像像素，CSS 尺寸缩放回逻辑尺寸
    if (canvas.width !== imgW.value)
      canvas.width = imgW.value;
    if (canvas.height !== imgH.value)
      canvas.height = imgH.value;
    canvas.style.width = `${Math.round(imgW.value / scaleFactor.value)}px`;
    canvas.style.height = `${Math.round(imgH.value / scaleFactor.value)}px`;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, 0, 0, imgW.value, imgH.value);

    const r = selection.rect.value;

    // 暗化抠图：选区外 40% 黑色，选区内还原全亮度
    ctx.fillStyle = `rgba(0,0,0,${DIM_ALPHA})`;
    if (r && r.w > 0 && r.h > 0) {
      ctx.clearRect(r.x, r.y, r.w, r.h);
      ctx.fillRect(0, 0, imgW.value, r.y);
      ctx.fillRect(0, r.y + r.h, imgW.value, imgH.value - r.y - r.h);
      ctx.fillRect(0, r.y, r.x, r.h);
      ctx.fillRect(r.x + r.w, r.y, imgW.value - r.x - r.w, r.h);
      ctx.drawImage(img, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    }
    else {
      ctx.fillRect(0, 0, imgW.value, imgH.value);
    }

    // 窗口模式：高亮窗口帧
    if (mode.value === 'window' && frames.value.length) {
      for (const f of frames.value) {
        const active = selection.hoveredFrame.value === f;
        ctx.strokeStyle = active ? '#ffffff' : 'rgba(255,255,255,0.35)';
        ctx.lineWidth = active ? 2 : 1;
        ctx.strokeRect(f.x + 0.5, f.y + 0.5, Math.max(1, f.w - 1), Math.max(1, f.h - 1));
      }
    }

    // 选区边框 + 手柄
    if (r && r.w > 0 && r.h > 0) {
      ctx.strokeStyle = SELECTION_BORDER;
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x + 1, r.y + 1, Math.max(1, r.w - 2), Math.max(1, r.h - 2));

      // 吸附指示线
      if (showSnapLines.value) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(77,195,255,0.9)';
        const s = selection.snapped.value;
        if (s.left)
          ctx.strokeRect(r.x + 0.5, 0, 0, imgH.value);
        if (s.right)
          ctx.strokeRect(r.x + r.w + 0.5, 0, 0, imgH.value);
        if (s.top)
          ctx.strokeRect(0, r.y + 0.5, imgW.value, 0);
        if (s.bottom)
          ctx.strokeRect(0, r.y + r.h + 0.5, imgW.value, 0);
      }

      // 十字辅助线（光标附近贯穿）
      if (showCrosshair.value && phaseIsActive()) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        const c = selection.cursor.value;
        ctx.strokeRect(c.x + 0.5, 0, 0, imgH.value);
        ctx.strokeRect(0, c.y + 0.5, imgW.value, 0);
      }

      drawHandles(ctx, r);
    }
  }

  function phaseIsActive(): boolean {
    return selection.phase.value !== 'idle';
  }

  function drawHandles(ctx: CanvasRenderingContext2D, r: Rect): void {
    const h = HANDLE_SIZE_PX * scaleFactor.value;
    const points = [
      { x: r.x, y: r.y },
      { x: r.x + r.w / 2, y: r.y },
      { x: r.x + r.w, y: r.y },
      { x: r.x + r.w, y: r.y + r.h / 2 },
      { x: r.x + r.w, y: r.y + r.h },
      { x: r.x + r.w / 2, y: r.y + r.h },
      { x: r.x, y: r.y + r.h },
      { x: r.x, y: r.y + r.h / 2 },
    ];
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = SELECTION_BORDER;
    ctx.lineWidth = 1;
    for (const p of points) {
      ctx.beginPath();
      ctx.rect(p.x - h / 2, p.y - h / 2, h, h);
      ctx.fill();
      ctx.stroke();
    }
  }

  function updateMagnifier(): void {
    const canvas = magnifierRef.value;
    const img = image.value;
    const info = infoRef.value;
    if (!canvas || !img || !showMagnifier.value)
      return;

    const c = selection.cursor.value;
    const px = c.x;
    const py = c.y;

    // 采样源图区域
    const region = (MAGNIFIER_SIZE / 2 / MAGNIFIER_ZOOM) * scaleFactor.value;
    const sx = clamp(px - region / 2, 0, Math.max(0, imgW.value - region));
    const sy = clamp(py - region / 2, 0, Math.max(0, imgH.value - region));

    const ctx = canvas.getContext('2d');
    if (!ctx)
      return;
    canvas.width = MAGNIFIER_SIZE;
    canvas.height = MAGNIFIER_SIZE;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, MAGNIFIER_SIZE, MAGNIFIER_SIZE);
    ctx.drawImage(img, sx, sy, region, region, 0, 0, MAGNIFIER_SIZE, MAGNIFIER_SIZE);

    // 中心十字
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(MAGNIFIER_SIZE / 2, 0);
    ctx.lineTo(MAGNIFIER_SIZE / 2, MAGNIFIER_SIZE);
    ctx.moveTo(0, MAGNIFIER_SIZE / 2);
    ctx.lineTo(MAGNIFIER_SIZE, MAGNIFIER_SIZE / 2);
    ctx.stroke();

    // 边框
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, MAGNIFIER_SIZE - 1, MAGNIFIER_SIZE - 1);

    // 中心像素色值
    let rgb = 'rgb(0,0,0)';
    try {
      const tmp = document.createElement('canvas');
      tmp.width = Math.ceil(region);
      tmp.height = Math.ceil(region);
      const tctx = tmp.getContext('2d');
      if (tctx) {
        tctx.drawImage(img, sx, sy, Math.ceil(region), Math.ceil(region), 0, 0, Math.ceil(region), Math.ceil(region));
        const data = tctx.getImageData(Math.floor(region / 2), Math.floor(region / 2), 1, 1).data;
        rgb = `rgb(${data[0]},${data[1]},${data[2]})`;
      }
    }
    catch (e) {
      logger.debug('capture-overlay', '采样像素色值失败', e);
    }

    if (info)
      info.textContent = `${Math.round(px)}, ${Math.round(py)}  ${rgb}`;
  }

  function confirm(): void {
    if (isConfirming.value)
      return;
    isConfirming.value = true;
    let r = selection.rect.value;
    if (!r || r.w < 1 || r.h < 1)
      r = { x: 0, y: 0, w: imgW.value, h: imgH.value };
    const x = Math.max(0, Math.round(r.x));
    const y = Math.max(0, Math.round(r.y));
    const w = Math.max(1, Math.min(Math.round(r.w), imgW.value - x));
    const h = Math.max(1, Math.min(Math.round(r.h), imgH.value - y));
    invoke('confirm_overlay_capture', {
      path: capturePath.value,
      x,
      y,
      width: w,
      height: h,
      pluginId: 'screenshot',
    }).catch((e: unknown) => {
      logger.error('capture-overlay', '确认截图失败', e);
      isConfirming.value = false;
    });
    // 窗口由 Rust 销毁；此处不再主动 close，避免竞态
  }

  function cancel(): void {
    invoke('cancel_overlay_capture').catch((e: unknown) => logger.warn('capture-overlay', '取消截图失败', e));
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
    }
    else if (e.key === 'Enter') {
      e.preventDefault();
      confirm();
    }
    else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selection.nudge(-(e.shiftKey ? 10 : 1) * scaleFactor.value, 0);
    }
    else if (e.key === 'ArrowRight') {
      e.preventDefault();
      selection.nudge((e.shiftKey ? 10 : 1) * scaleFactor.value, 0);
    }
    else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selection.nudge(0, -(e.shiftKey ? 10 : 1) * scaleFactor.value);
    }
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      selection.nudge(0, (e.shiftKey ? 10 : 1) * scaleFactor.value);
    }
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0)
      return;
    const pos = screenToImage(e.clientX, e.clientY);
    selection.onPointerDown(pos.x, pos.y, e.shiftKey);
    canvasRef.value?.setPointerCapture(e.pointerId);
    drawOverlay();
  }

  function onPointerMove(e: PointerEvent): void {
    const pos = screenToImage(e.clientX, e.clientY);
    selection.onPointerMove(pos.x, pos.y);
    drawOverlay();
    updateMagnifier();
  }

  function onPointerUp(): void {
    selection.onPointerUp();
    drawOverlay();
  }

  function onCanvasWheel(e: WheelEvent): void {
    // 覆盖层不响应缩放，避免误操作（滚轮缩放选区为二期可选）
    e.preventDefault();
  }

  async function loadFrames(): Promise<void> {
    if (mode.value !== 'window')
      return;
    try {
      frames.value = await invoke<WindowFrame[]>('get_window_frames', {
        displayId: displayId.value,
        pluginId: 'screenshot',
      });
    }
    catch (e) {
      logger.warn('capture-overlay', '获取窗口帧失败', e);
    }
  }

  async function setup(file: string, sf: number, display: number, captureMode: string): Promise<void> {
    mode.value = captureMode === 'window' ? 'window' : 'area';
    scaleFactor.value = sf;
    displayId.value = display;
    capturePath.value = file;
    try {
      const img = new Image();
      img.src = convertFileSrc(file);
      await img.decode();
      presentation.signal.throwIfAborted();
      image.value = img;
      imgW.value = img.naturalWidth;
      imgH.value = img.naturalHeight;
      await loadFrames();
      confirmHint.value = mode.value === 'window' ? t('captureOverlay.windowModeHint') : '';
      await presentation.present();
      drawOverlay();
    }
    catch (e: unknown) {
      await presentation.fail(e);
    }
  }

  onMounted(() => {
    const handler = (e: KeyboardEvent): void => onKeyDown(e);
    document.addEventListener('keydown', handler);
    cleanups.push(() => document.removeEventListener('keydown', handler));
  });

  onUnmounted(() => {
    cleanups.forEach(fn => fn());
  });

  return {
    image,
    showCrosshair,
    showMagnifier,
    showSnapLines,
    confirmHint,
    isConfirming,
    screenToImage,
    drawOverlay,
    updateMagnifier,
    confirm,
    cancel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onCanvasWheel,
    setup,
  };
}
