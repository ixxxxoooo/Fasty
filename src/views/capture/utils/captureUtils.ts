// @author ixxxxoooo
// 截图覆盖层纯函数：选区几何、手柄命中、吸附、窗口帧转换（图像像素坐标系）

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface WindowFrame {
  app: string
  title: string
  x: number
  y: number
  w: number
  h: number
}

export interface SnapResult {
  rect: Rect
  left: boolean
  right: boolean
  top: boolean
  bottom: boolean
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** 由两个对角点归一化为左上角 + 宽高的选区 */
export function normalizeRect(x1: number, y1: number, x2: number, y2: number): Rect {
  const x = Math.min(x1, x2);
  const y = Math.min(y1, y2);
  return { x, y, w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
}

/** 命中测试：优先手柄，其次选区内部（返回 'move'），否则 null */
export function hitTestRect(rect: Rect, px: number, py: number, handleSize: number): ResizeHandle | 'move' | null {
  const r = rect.w / 2;
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  // 手柄位于四角与四边中点
  const corners: { h: ResizeHandle, x: number, y: number }[] = [
    { h: 'nw', x: rect.x, y: rect.y },
    { h: 'ne', x: rect.x + rect.w, y: rect.y },
    { h: 'se', x: rect.x + rect.w, y: rect.y + rect.h },
    { h: 'sw', x: rect.x, y: rect.y + rect.h },
  ];
  const edges: { h: ResizeHandle, x: number, y: number }[] = [
    { h: 'n', x: cx, y: rect.y },
    { h: 'e', x: rect.x + rect.w, y: cy },
    { h: 's', x: cx, y: rect.y + rect.h },
    { h: 'w', x: rect.x, y: cy },
  ];
  const tolerance = Math.max(handleSize, Math.min(r, 24));
  for (const c of corners) {
    if (Math.abs(px - c.x) <= tolerance && Math.abs(py - c.y) <= tolerance)
      return c.h;
  }
  for (const e of edges) {
    if (Math.abs(px - e.x) <= tolerance && Math.abs(py - e.y) <= tolerance)
      return e.h;
  }
  if (px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h)
    return 'move';
  return null;
}

/** 按手柄调整选区；返回新 Rect（保证最小尺寸，可选等比锁定） */
export function resizeRect(
  rect: Rect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  minSize: number,
  aspectLock = false,
): Rect {
  const leftFixed = !handle.includes('w');
  const rightFixed = !handle.includes('e');
  const topFixed = !handle.includes('n');
  const bottomFixed = !handle.includes('s');

  let left = leftFixed ? rect.x : rect.x + dx;
  let top = topFixed ? rect.y : rect.y + dy;
  let right = rightFixed ? rect.x + rect.w : rect.x + rect.w + dx;
  let bottom = bottomFixed ? rect.y + rect.h : rect.y + rect.h + dy;

  // 防止跨越固定边（保证拖动方向一致）
  if (!leftFixed)
    left = Math.min(left, right - minSize);
  if (!rightFixed)
    right = Math.max(right, left + minSize);
  if (!topFixed)
    top = Math.min(top, bottom - minSize);
  if (!bottomFixed)
    bottom = Math.max(bottom, top + minSize);

  let w = right - left;
  let h = bottom - top;

  // 角点手柄按当前宽高比锁定（Shift）
  const isCorner = handle.length === 2;
  if (aspectLock && isCorner && w > 0 && h > 0) {
    const ratio = rect.w / rect.h;
    const byWidth = w;
    const byHeight = h * ratio;
    if (Math.abs(byWidth - w) < Math.abs(byHeight - w)) {
      h = byWidth / ratio;
    }
    else {
      w = byHeight;
    }
    // 锚定固定边重新计算
    if (rightFixed)
      left = right - w;
    if (!rightFixed && leftFixed)
      right = left + w;
    if (bottomFixed)
      top = bottom - h;
    if (!bottomFixed && topFixed)
      bottom = top + h;
  }

  return { x: left, y: top, w, h };
}

/** 方向键微调选区（边界内） */
export function nudgeRect(rect: Rect, dx: number, dy: number, boundsW: number, boundsH: number): Rect {
  const x = clamp(rect.x + dx, 0, Math.max(0, boundsW - rect.w));
  const y = clamp(rect.y + dy, 0, Math.max(0, boundsH - rect.h));
  return { ...rect, x, y };
}

/** 由窗口帧提取吸附线（垂直 x / 水平 y），并去重、裁剪到图像内 */
export function snapLinesFromFrames(frames: WindowFrame[], imgW: number, imgH: number): { vx: number[], hy: number[] } {
  const vx = new Set<number>();
  const hy = new Set<number>();
  for (const f of frames) {
    const l = clamp(f.x, 0, imgW);
    const r = clamp(f.x + f.w, 0, imgW);
    const t = clamp(f.y, 0, imgH);
    const b = clamp(f.y + f.h, 0, imgH);
    vx.add(l);
    vx.add(r);
    hy.add(t);
    hy.add(b);
  }
  return { vx: [...vx].sort((a, b) => a - b), hy: [...hy].sort((a, b) => a - b) };
}

/** 将选区边缘吸附到最近的参考线（阈值内） */
export function snapRect(rect: Rect, vx: number[], hy: number[], threshold: number): SnapResult {
  const nearest = (value: number, lines: number[]): number | null => {
    let best: number | null = null;
    let bestDist = threshold;
    for (const line of lines) {
      const dist = Math.abs(line - value);
      if (dist <= bestDist) {
        bestDist = dist;
        best = line;
      }
    }
    return best;
  };

  const snappedLeft = nearest(rect.x, vx);
  const snappedRight = nearest(rect.x + rect.w, vx);
  const snappedTop = nearest(rect.y, hy);
  const snappedBottom = nearest(rect.y + rect.h, hy);

  const out: Rect = { ...rect };
  if (snappedLeft !== null) {
    out.x = snappedLeft;
    out.w = rect.w + (rect.x - snappedLeft);
  }
  if (snappedRight !== null)
    out.w = snappedRight - out.x;
  if (snappedTop !== null) {
    out.y = snappedTop;
    out.h = rect.h + (rect.y - snappedTop);
  }
  if (snappedBottom !== null)
    out.h = snappedBottom - out.y;

  return {
    rect: out,
    left: snappedLeft !== null,
    right: snappedRight !== null,
    top: snappedTop !== null,
    bottom: snappedBottom !== null,
  };
}

/** 将窗口帧转换为图像内选区（clamp） */
export function rectForWindow(frame: WindowFrame, imgW: number, imgH: number): Rect {
  const x = clamp(frame.x, 0, imgW);
  const y = clamp(frame.y, 0, imgH);
  const w = clamp(frame.w, 0, imgW - x);
  const h = clamp(frame.h, 0, imgH - y);
  return { x, y, w, h };
}
