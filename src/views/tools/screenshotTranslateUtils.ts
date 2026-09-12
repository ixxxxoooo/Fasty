// @author ixxxxoooo
// 截图原图叠字翻译：配色采样、字号适配、块绘制

export interface TranslatePatch {
  x: number
  y: number
  width: number
  height: number
  text: string
  bg: string
  fg: string
}

/** 文本是否以中文为主（已是中文则不必再译） */
export function isMostlyChinese(text: string): boolean {
  const sample = text.slice(0, 400);
  const cjk = [...sample].filter(c => c >= '\u4E00' && c <= '\u9FFF').length;
  const letters = [...sample].filter(c => /[A-Z]/i.test(c)).length;
  return cjk > 0 && cjk >= letters;
}

/**
 * @deprecated 截图翻译已固定译为中文；保留供旧测试兼容
 * 根据文本是否含 CJK 决定翻译方向
 */
export function detectTranslatePair(text: string): { from: string, to: string } {
  if (isMostlyChinese(text))
    return { from: 'zh-CN', to: 'zh-CN' };
  return { from: 'auto', to: 'zh-CN' };
}

/** 从原图像素块采样平均色，并给出对比文字色 */
export function sampleBlockColors(
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
): { bg: string, fg: string } {
  const tw = Math.max(1, Math.min(24, Math.floor(width)));
  const th = Math.max(1, Math.min(24, Math.floor(height)));
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  const ctx = c.getContext('2d');
  if (!ctx)
    return { bg: '#ffffff', fg: '#111111' };
  try {
    ctx.drawImage(image, Math.max(0, x), Math.max(0, y), Math.max(1, width), Math.max(1, height), 0, 0, tw, th);
    const data = ctx.getImageData(0, 0, tw, th).data;
    let r = 0;
    let g = 0;
    let b = 0;
    const n = tw * th;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
    }
    r = Math.round(r / n);
    g = Math.round(g / n);
    b = Math.round(b / n);
    // 盖住原文：略提亮/压暗，接近微信白底卡
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const bg
      = lum > 0.55
        ? `rgb(${Math.min(255, r + 40)},${Math.min(255, g + 40)},${Math.min(255, b + 40)})`
        : `rgb(${Math.min(255, r + 55)},${Math.min(255, g + 55)},${Math.min(255, b + 55)})`;
    const fg = lum > 0.55 ? '#1a1a1a' : '#111111';
    return { bg, fg };
  }
  catch {
    return { bg: '#ffffff', fg: '#111111' };
  }
}

/** 在矩形内折行并返回行列表 */
export function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const raw = text.replace(/\s+/g, ' ').trim();
  if (!raw)
    return [];
  const lines: string[] = [];
  let line = '';
  for (const ch of raw) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = ch.trimStart();
    }
    else {
      line = next;
    }
  }
  if (line)
    lines.push(line);
  return lines;
}

/**
 * 略微放大覆盖框，方便显示更大字号（微信风格）
 */
export function inflateTranslateBox(
  x: number,
  y: number,
  width: number,
  height: number,
): { x: number, y: number, width: number, height: number } {
  const padX = Math.max(6, width * 0.08);
  const padY = Math.max(8, height * 0.36);
  return {
    x: x - padX / 2,
    y: y - padY / 2,
    width: width + padX,
    height: height + padY,
  };
}

/** 选择能装进框的最大字号（偏大字号，便于阅读） */
export function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  boxW: number,
  boxH: number,
  min = 12,
  max = 72,
): { fontSize: number, lines: string[] } {
  const pad = 3;
  const availW = Math.max(8, boxW - pad * 2);
  const availH = Math.max(8, boxH - pad * 2);
  for (let size = Math.min(max, Math.floor(availH * 0.92)); size >= min; size -= 1) {
    ctx.font = `600 ${size}px -apple-system, system-ui, "PingFang SC", sans-serif`;
    const lines = wrapTextLines(ctx, text, availW);
    const lineH = size * 1.2;
    if (lines.length * lineH <= availH + 0.5)
      return { fontSize: size, lines };
  }
  ctx.font = `600 ${min}px -apple-system, system-ui, "PingFang SC", sans-serif`;
  return { fontSize: min, lines: wrapTextLines(ctx, text, availW) };
}

/** 在画布上绘制微信风格译文覆盖块 */
export function drawTranslatePatches(
  ctx: CanvasRenderingContext2D,
  patches: TranslatePatch[],
  compensate: number = 1,
): void {
  for (const patch of patches) {
    if (!patch.text || patch.width < 2 || patch.height < 2)
      continue;
    ctx.save();
    const radius = Math.min(6 * compensate, patch.height / 4, patch.width / 4);
    ctx.fillStyle = patch.bg;
    roundRect(ctx, patch.x, patch.y, patch.width, patch.height, radius);
    ctx.fill();
    const { fontSize, lines } = fitFontSize(ctx, patch.text, patch.width, patch.height);
    const lineH = fontSize * 1.2;
    const totalH = lines.length * lineH;
    let y = patch.y + (patch.height - totalH) / 2 + fontSize;
    ctx.fillStyle = patch.fg;
    ctx.font = `600 ${fontSize}px -apple-system, system-ui, "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const cx = patch.x + patch.width / 2;
    for (const line of lines) {
      ctx.fillText(line, cx, y);
      y += lineH;
    }
    ctx.restore();
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** 有限并发映射，避免翻译 API 被打爆 */
export async function mapPool<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = Array.from({ length: items.length }) as R[];
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return results;
}
