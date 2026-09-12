// @author ixxxxoooo
// 截图标注绘制工具：箭头样式、笔刷路径、马赛克缓存

import type { ArrowStyle, DrawShape } from './types';

/** 沿点列描边（画笔 / 橡皮 / 马赛克共用） */
export function strokePoints(
  ctx: CanvasRenderingContext2D,
  points: { x: number, y: number }[],
  lineWidth: number,
): void {
  if (points.length < 1)
    return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  if (points.length === 1) {
    ctx.lineTo(points[0].x + 0.01, points[0].y);
  }
  else {
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  }
  ctx.stroke();
}

/** 绘制箭头（三种样式） */
export function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  lineWidth: number,
  style: ArrowStyle = 'classic',
  compensate: number = 1,
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1)
    return;
  const angle = Math.atan2(dy, dx);
  const lw = Math.max(1, lineWidth * compensate);

  if (style === 'tapered') {
    // 微信风：尾端极细 → 杆身渐粗 → 颈部接更宽的实心三角箭头（有明显肩线）
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;
    const headLen = Math.min(len * 0.42, Math.max(14 * compensate, lw * 5.5));
    const shaftLen = Math.max(0, len - headLen);
    const tailHalf = Math.max(0.4 * compensate, lw * 0.22);
    const shaftHalf = Math.max(lw * 0.95, headLen * 0.16);
    const headHalf = Math.max(shaftHalf * 1.85, headLen * 0.42);
    const nx = x1 + ux * shaftLen;
    const ny = y1 + uy * shaftLen;

    // 杆身：尾细 → 颈粗
    ctx.beginPath();
    ctx.moveTo(x1 + px * tailHalf, y1 + py * tailHalf);
    ctx.lineTo(nx + px * shaftHalf, ny + py * shaftHalf);
    ctx.lineTo(nx - px * shaftHalf, ny - py * shaftHalf);
    ctx.lineTo(x1 - px * tailHalf, y1 - py * tailHalf);
    ctx.closePath();
    ctx.fill();

    // 箭头：底边宽于杆身，形成肩线
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(nx + px * headHalf, ny + py * headHalf);
    ctx.lineTo(nx - px * headHalf, ny - py * headHalf);
    ctx.closePath();
    ctx.fill();
    return;
  }

  const headLen = Math.max(10 * compensate, lw * 4.5);

  if (style === 'filled') {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - Math.cos(angle) * headLen * 0.55, y2 - Math.sin(angle) * headLen * 0.55);
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 7), y2 - headLen * Math.sin(angle - Math.PI / 7));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 7), y2 - headLen * Math.sin(angle + Math.PI / 7));
    ctx.closePath();
    ctx.fill();
    return;
  }

  // classic：线段 + 两翼
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineWidth = lw;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
  ctx.stroke();
}

/** 从原图生成一次像素化缓存（微信马赛克底图） */
export function buildMosaicCache(source: HTMLImageElement | HTMLCanvasElement, blockSize: number): HTMLCanvasElement {
  const w = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const h = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  const bs = Math.max(4, Math.floor(blockSize));
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.ceil(w / bs));
  small.height = Math.max(1, Math.ceil(h / bs));
  const sctx = small.getContext('2d')!;
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(source, 0, 0, small.width, small.height);

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d')!;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(small, 0, 0, w, h);
  return out;
}

/**
 * 沿轨迹刷出马赛克：用笔刷蒙版从像素化底图取样。
 * 避免每次重绘 getImageData 全图，解决马赛克后卡顿/画笔画不上。
 */
export function drawMosaicStroke(
  ctx: CanvasRenderingContext2D,
  mosaicCache: HTMLCanvasElement,
  points: { x: number, y: number }[],
  brushWidth: number,
): void {
  if (points.length < 1)
    return;
  const w = mosaicCache.width;
  const h = mosaicCache.height;
  const mask = document.createElement('canvas');
  mask.width = w;
  mask.height = h;
  const mctx = mask.getContext('2d')!;
  mctx.strokeStyle = '#fff';
  mctx.fillStyle = '#fff';
  strokePoints(mctx, points, brushWidth);

  const stamped = document.createElement('canvas');
  stamped.width = w;
  stamped.height = h;
  const sctx = stamped.getContext('2d')!;
  sctx.drawImage(mosaicCache, 0, 0);
  sctx.globalCompositeOperation = 'destination-in';
  sctx.drawImage(mask, 0, 0);
  ctx.drawImage(stamped, 0, 0);
}

/** 估算文字包围盒（用于选中/拖动） */
export function measureTextBounds(
  ctx: CanvasRenderingContext2D,
  shape: DrawShape,
  compensate: number = 1,
): { x: number, y: number, w: number, h: number } {
  const fs = (shape.fontSize ?? 16) * compensate;
  ctx.font = `${fs}px -apple-system, system-ui, sans-serif`;
  const text = shape.text ?? '';
  const metrics = ctx.measureText(text);
  const w = Math.max(metrics.width, fs * 0.5);
  const h = fs * 1.25;
  // fillText 基线在 shape.y，包围盒向上扩 ascent
  return { x: shape.x, y: shape.y - fs, w, h };
}

/** 表情贴纸包围盒（中心点定位） */
export function measureStickerBounds(
  shape: DrawShape,
  compensate: number = 1,
): { x: number, y: number, w: number, h: number } {
  const fs = (shape.fontSize ?? 48) * compensate;
  return { x: shape.x - fs / 2, y: shape.y - fs / 2, w: fs, h: fs };
}

export function hitTestText(
  ctx: CanvasRenderingContext2D,
  shape: DrawShape,
  px: number,
  py: number,
  pad: number = 6,
): boolean {
  const b = measureTextBounds(ctx, shape, 1);
  return px >= b.x - pad && px <= b.x + b.w + pad && py >= b.y - pad && py <= b.y + b.h + pad;
}

export function hitTestSticker(shape: DrawShape, px: number, py: number, pad: number = 6): boolean {
  const b = measureStickerBounds(shape, 1);
  return px >= b.x - pad && px <= b.x + b.w + pad && py >= b.y - pad && py <= b.y + b.h + pad;
}
