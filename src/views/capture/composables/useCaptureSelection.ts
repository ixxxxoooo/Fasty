// @author ixxxxoooo
// 截图覆盖层 — 选区状态机（图像像素坐标系）：创建/移动/调整大小 + 吸附

import type { Ref } from 'vue';
import type { Rect, ResizeHandle, WindowFrame } from '../utils/captureUtils';
import { computed, ref } from 'vue';
import {
  hitTestRect,
  normalizeRect,
  nudgeRect,
  rectForWindow,
  resizeRect,
  snapLinesFromFrames,
  snapRect,
} from '../utils/captureUtils';

export interface UseCaptureSelectionOptions {
  imgW: Ref<number>
  imgH: Ref<number>
  scaleFactor: Ref<number>
  frames: Ref<WindowFrame[]>
}

export type SelectionPhase = 'idle' | 'creating' | 'moving' | 'resizing';

export function useCaptureSelection(options: UseCaptureSelectionOptions) {
  const { imgW, imgH, scaleFactor, frames } = options;

  const rect = ref<Rect | null>(null);
  const phase = ref<SelectionPhase>('idle');
  const activeHandle = ref<ResizeHandle | null>(null);
  const cursor = ref({ x: 0, y: 0 });
  const snapped = ref({ left: false, right: false, top: false, bottom: false });
  const hoveredFrame = ref<WindowFrame | null>(null);
  const shiftLock = ref(false);

  const dragStartX = ref(0);
  const dragStartY = ref(0);

  const snapLines = computed(() => snapLinesFromFrames(frames.value, imgW.value, imgH.value));
  const snapThreshold = computed(() => Math.round(6 * scaleFactor.value));

  const hasSelection = computed(() => rect.value !== null);

  function reset(): void {
    rect.value = null;
    phase.value = 'idle';
    activeHandle.value = null;
    snapped.value = { left: false, right: false, top: false, bottom: false };
    hoveredFrame.value = null;
    shiftLock.value = false;
  }

  function applySnap(r: Rect): Rect {
    if (!r.w || !r.h)
      return r;
    const result = snapRect(r, snapLines.value.vx, snapLines.value.hy, snapThreshold.value);
    snapped.value = {
      left: result.left,
      right: result.right,
      top: result.top,
      bottom: result.bottom,
    };
    return result.rect;
  }

  function hitFrame(px: number, py: number): WindowFrame | null {
    for (let i = frames.value.length - 1; i >= 0; i--) {
      const f = frames.value[i];
      if (px >= f.x && px <= f.x + f.w && py >= f.y && py <= f.y + f.h)
        return f;
    }
    return null;
  }

  function onPointerDown(px: number, py: number, shift = false): void {
    dragStartX.value = px;
    dragStartY.value = py;
    shiftLock.value = shift;
    cursor.value = { x: px, y: py };
    const r = rect.value;

    if (r) {
      const hit = hitTestRect(r, px, py, Math.round(8 * scaleFactor.value));
      if (hit && hit !== 'move') {
        phase.value = 'resizing';
        activeHandle.value = hit;
        return;
      }
      if (hit === 'move') {
        phase.value = 'moving';
        return;
      }
    }

    // 点击窗口帧 → 直接选中该窗口
    const frame = hitFrame(px, py);
    if (frame) {
      rect.value = applySnap(rectForWindow(frame, imgW.value, imgH.value));
      phase.value = 'idle';
      return;
    }

    // 新建选区
    phase.value = 'creating';
    rect.value = { x: px, y: py, w: 0, h: 0 };
  }

  function onPointerMove(px: number, py: number): void {
    cursor.value = { x: px, y: py };
    if (frames.value.length)
      hoveredFrame.value = hitFrame(px, py);

    if (phase.value === 'idle')
      return;

    const r = rect.value;
    if (!r)
      return;

    if (phase.value === 'creating') {
      rect.value = applySnap(normalizeRect(r.x, r.y, px, py));
      return;
    }
    if (phase.value === 'resizing' && activeHandle.value) {
      rect.value = resizeRect(
        r,
        activeHandle.value,
        px - dragStartX.value,
        py - dragStartY.value,
        Math.round(2 * scaleFactor.value),
        shiftLock.value,
      );
      return;
    }
    if (phase.value === 'moving') {
      const nx = r.x + px - dragStartX.value;
      const ny = r.y + py - dragStartY.value;
      rect.value = {
        ...r,
        x: Math.max(0, Math.min(nx, imgW.value - r.w)),
        y: Math.max(0, Math.min(ny, imgH.value - r.h)),
      };
    }
  }

  function onPointerUp(): void {
    if (phase.value === 'creating' && rect.value && rect.value.w < 1 && rect.value.h < 1)
      rect.value = null; // 误触未拖出选区 → 清除
    phase.value = 'idle';
    activeHandle.value = null;
    shiftLock.value = false;
  }

  function nudge(dx: number, dy: number): void {
    if (!rect.value)
      return;
    rect.value = nudgeRect(rect.value, dx, dy, imgW.value, imgH.value);
  }

  function selectFull(): void {
    rect.value = { x: 0, y: 0, w: imgW.value, h: imgH.value };
    phase.value = 'idle';
  }

  function cursorHandle(): ResizeHandle | 'move' | null {
    const r = rect.value;
    if (!r || phase.value !== 'idle')
      return null;
    return hitTestRect(r, cursor.value.x, cursor.value.y, Math.round(8 * scaleFactor.value));
  }

  return {
    rect,
    phase,
    cursor,
    snapped,
    hoveredFrame,
    hasSelection,
    reset,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    nudge,
    selectFull,
    cursorHandle,
  };
}
