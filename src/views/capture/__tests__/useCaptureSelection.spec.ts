// @author ixxxxoooo
// 截图覆盖层选区状态机单测

import type { WindowFrame } from '../utils/captureUtils';
import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { useCaptureSelection } from '../composables/useCaptureSelection';

function setup(frames: WindowFrame[] = []) {
  const imgW = ref(1000);
  const imgH = ref(800);
  const scaleFactor = ref(2);
  const framesRef = ref(frames);
  return useCaptureSelection({ imgW, imgH, scaleFactor, frames: framesRef });
}

describe('useCaptureSelection', () => {
  it('creates a selection by dragging', () => {
    const sel = setup();
    sel.onPointerDown(100, 100);
    sel.onPointerMove(300, 250);
    expect(sel.rect.value).toEqual({ x: 100, y: 100, w: 200, h: 150 });
    sel.onPointerUp();
    expect(sel.phase.value).toBe('idle');
  });

  it('creates a selection dragging in reverse direction', () => {
    const sel = setup();
    sel.onPointerDown(300, 250);
    sel.onPointerMove(100, 100);
    expect(sel.rect.value).toEqual({ x: 100, y: 100, w: 200, h: 150 });
  });

  it('discards a zero-size accidental click', () => {
    const sel = setup();
    sel.onPointerDown(100, 100);
    sel.onPointerMove(100, 100);
    sel.onPointerUp();
    expect(sel.rect.value).toBeNull();
  });

  it('moves an existing selection', () => {
    const sel = setup();
    sel.onPointerDown(100, 100);
    sel.onPointerMove(300, 250);
    sel.onPointerUp();

    // 命中选区内部 → moving
    sel.onPointerDown(200, 175);
    sel.onPointerMove(260, 195);
    expect(sel.phase.value).toBe('moving');
    expect(sel.rect.value?.x).toBe(160);
    expect(sel.rect.value?.y).toBe(120);
    sel.onPointerUp();
  });

  it('resizes via a handle', () => {
    const sel = setup();
    sel.onPointerDown(100, 100);
    sel.onPointerMove(300, 250);
    sel.onPointerUp();

    sel.onPointerDown(300, 100); // 右上角 ne
    expect(sel.phase.value).toBe('resizing');
    sel.onPointerMove(320, 100);
    expect(sel.rect.value?.w).toBe(220);
    expect(sel.rect.value?.h).toBe(150);
    sel.onPointerUp();
  });

  it('selects a window frame on click', () => {
    const frame: WindowFrame = { app: 'Safari', title: 'Page', x: 100, y: 80, w: 400, h: 300 };
    const sel = setup([frame]);
    sel.onPointerDown(200, 150);
    expect(sel.rect.value).toEqual({ x: 100, y: 80, w: 400, h: 300 });
    expect(sel.phase.value).toBe('idle');
  });

  it('nudges with arrow steps', () => {
    const sel = setup();
    sel.onPointerDown(100, 100);
    sel.onPointerMove(300, 250);
    sel.onPointerUp();
    sel.nudge(-5, 3);
    expect(sel.rect.value).toEqual({ x: 95, y: 103, w: 200, h: 150 });
  });

  it('nudge stays within image bounds', () => {
    const sel = setup();
    sel.onPointerDown(0, 0);
    sel.onPointerMove(100, 100);
    sel.onPointerUp();
    sel.nudge(-50, -50);
    expect(sel.rect.value).toEqual({ x: 0, y: 0, w: 100, h: 100 });
  });
});
