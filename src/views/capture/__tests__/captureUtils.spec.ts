// @author ixxxxoooo
// 截图覆盖层纯函数单测

import { describe, expect, it } from 'vitest';
import {
  clamp,
  hitTestRect,
  normalizeRect,
  nudgeRect,
  rectForWindow,
  resizeRect,
  snapLinesFromFrames,
  snapRect,
} from '../utils/captureUtils';

describe('capture utils', () => {
  it('clamps values', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(99, 0, 10)).toBe(10);
  });

  it('normalizes a drag rectangle from any diagonal', () => {
    expect(normalizeRect(100, 200, 40, 80)).toEqual({ x: 40, y: 80, w: 60, h: 120 });
    expect(normalizeRect(10, 10, 10, 10)).toEqual({ x: 10, y: 10, w: 0, h: 0 });
  });

  it('hit-tests handles, body, and outside', () => {
    const rect = { x: 100, y: 100, w: 200, h: 100 };
    // 角点
    expect(hitTestRect(rect, 100, 100, 20)).toBe('nw');
    expect(hitTestRect(rect, 300, 200, 20)).toBe('se');
    // 边中点
    expect(hitTestRect(rect, 200, 100, 20)).toBe('n');
    expect(hitTestRect(rect, 300, 150, 20)).toBe('e');
    // 内部
    expect(hitTestRect(rect, 200, 150, 20)).toBe('move');
    // 外部
    expect(hitTestRect(rect, 50, 50, 20)).toBeNull();
  });

  it('resizes from an east handle keeping west edge fixed', () => {
    const rect = { x: 100, y: 100, w: 200, h: 100 };
    const out = resizeRect(rect, 'e', 40, 0, 10);
    expect(out.x).toBe(100);
    expect(out.w).toBe(240);
    expect(out.h).toBe(100);
  });

  it('resizes from a south-west handle keeping north-east fixed', () => {
    const rect = { x: 100, y: 100, w: 200, h: 100 };
    const out = resizeRect(rect, 'sw', -20, 30, 10);
    expect(out.x).toBe(80);
    expect(out.y).toBe(100);
    expect(out.w).toBe(220);
    expect(out.h).toBe(130);
  });

  it('enforces minimum size when shrinking', () => {
    const rect = { x: 100, y: 100, w: 200, h: 100 };
    const out = resizeRect(rect, 'e', -500, 0, 10);
    expect(out.w).toBe(10);
  });

  it('locks aspect ratio on corner handles', () => {
    const rect = { x: 0, y: 0, w: 200, h: 100 };
    const out = resizeRect(rect, 'se', 100, 100, 10, true);
    // 宽高比 2:1，以宽度为准 → h = 300/2 = 150
    expect(out.h).toBeCloseTo(150);
  });

  it('nudges a selection within bounds', () => {
    expect(nudgeRect({ x: 10, y: 10, w: 50, h: 30 }, -5, 5, 100, 100)).toEqual({ x: 5, y: 15, w: 50, h: 30 });
    expect(nudgeRect({ x: 10, y: 10, w: 50, h: 30 }, -50, 50, 100, 100)).toEqual({ x: 0, y: 60, w: 50, h: 30 });
    expect(nudgeRect({ x: 90, y: 90, w: 50, h: 30 }, 50, 50, 100, 100)).toEqual({ x: 50, y: 70, w: 50, h: 30 });
  });

  it('builds snapped lines from window frames', () => {
    const frames = [
      { app: 'A', title: 'a', x: 100, y: 100, w: 200, h: 100 },
      { app: 'B', title: 'b', x: 400, y: 300, w: 100, h: 80 },
    ];
    const lines = snapLinesFromFrames(frames, 1000, 800);
    expect(lines.vx).toEqual([100, 300, 400, 500]);
    expect(lines.hy).toEqual([100, 200, 300, 380]);
  });

  it('snaps selection edges within the threshold', () => {
    const rect = { x: 103, y: 96, w: 150, h: 100 };
    const out = snapRect(rect, [100, 300], [100, 200], 8);
    expect(out.left).toBe(true);
    expect(out.top).toBe(true);
    expect(out.rect.x).toBe(100);
    expect(out.rect.y).toBe(100);
    expect(out.right).toBe(false);
  });

  it('does not snap beyond the threshold', () => {
    const rect = { x: 120, y: 120, w: 200, h: 100 };
    const out = snapRect(rect, [100, 300], [100, 200], 8);
    expect(out.left).toBe(false);
    expect(out.rect.x).toBe(120);
  });

  it('converts a window frame into a clamped in-image rect', () => {
    expect(rectForWindow({ app: 'A', title: 'a', x: -10, y: -5, w: 500, h: 400 }, 400, 300)).toEqual({
      x: 0,
      y: 0,
      w: 400,
      h: 300,
    });
  });
});
