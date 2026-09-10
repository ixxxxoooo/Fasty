// @author ixxxxoooo
// 颜色对比插件 — 颜色解析、格式转换与 WCAG 对比度计算

import type { ContrastLevel, ParsedColor } from './types';
import { CSS_NAMED_COLORS } from './constants';

/** 十六进制片段 → RGB 分量 */
export function hexToRgb(hex: string): readonly [number, number, number] {
  const cleaned = hex.replace(/^#/, '');
  let expanded = cleaned;
  if (cleaned.length === 3 || cleaned.length === 4) {
    expanded = cleaned
      .split('')
      .map(ch => ch + ch)
      .join('');
  }
  const r = Number.parseInt(expanded.slice(0, 2), 16);
  const g = Number.parseInt(expanded.slice(2, 4), 16);
  const b = Number.parseInt(expanded.slice(4, 6), 16);
  return [r, g, b];
}

/** RGB 分量 → 大写 HEX（#rrggbb） */
export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => Math.round(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** RGB → HSL（h:0-360, s/l:0-100） */
export function rgbToHsl(r: number, g: number, b: number): readonly [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  if (delta === 0)
    return [0, 0, Math.round(l * 100)];

  const s = delta / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) {
    h = 60 * (((gn - bn) / delta) % 6);
  }
  else if (max === gn) {
    h = 60 * ((bn - rn) / delta + 2);
  }
  else {
    h = 60 * ((rn - gn) / delta + 4);
  }
  if (h < 0)
    h += 360;
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

/** HSL → RGB（0-255） */
export function hslToRgb(h: number, s: number, l: number): readonly [number, number, number] {
  const sn = s / 100;
  const ln = l / 100;
  const chroma = (1 - Math.abs(2 * ln - 1)) * sn;
  const hue = ((h % 360) + 360) % 360;
  const segment = hue / 60;
  const x = chroma * (1 - Math.abs((segment % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (segment < 1) {
    [r, g, b] = [chroma, x, 0];
  }
  else if (segment < 2) {
    [r, g, b] = [x, chroma, 0];
  }
  else if (segment < 3) {
    [r, g, b] = [0, chroma, x];
  }
  else if (segment < 4) {
    [r, g, b] = [0, x, chroma];
  }
  else if (segment < 5) {
    [r, g, b] = [x, 0, chroma];
  }
  else {
    [r, g, b] = [chroma, 0, x];
  }
  const m = ln - chroma / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** RGB → CSS rgb() 字符串 */
export function toRgbString(rgb: readonly [number, number, number]): string {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

/** HSL → CSS hsl() 字符串 */
export function toHslString(hsl: readonly [number, number, number]): string {
  return `hsl(${hsl[0]}, ${hsl[1]}%, ${hsl[2]}%)`;
}

/** 单个 sRGB 通道 → 线性化亮度分量 */
function linearChannel(value: number): number {
  const s = value / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** 相对亮度（0-1），符合 WCAG 2.x 定义 */
export function relativeLuminance(rgb: readonly [number, number, number]): number {
  return 0.2126 * linearChannel(rgb[0]) + 0.7152 * linearChannel(rgb[1]) + 0.0722 * linearChannel(rgb[2]);
}

/** 两个颜色的 WCAG 对比度（1-21） */
export function contrastRatio(fg: readonly [number, number, number], bg: readonly [number, number, number]): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** 对比度比值 → WCAG 等级（normal 与 large 两套阈值取更高） */
export function getContrastLevel(ratio: number): ContrastLevel {
  if (ratio >= 7)
    return 'AAA';
  if (ratio >= 4.5)
    return 'AA';
  if (ratio >= 3)
    return 'AA_Large';
  return 'fail';
}

/** 从 '#rgb/#rgba/#rrggbb/#rrggbbaa' 或裸 hex 构建 ParsedColor */
export function parseHexToken(token: string): ParsedColor | null {
  const cleaned = token.replace(/^#/, '').trim();
  if (!/^(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(cleaned))
    return null;
  const rgb = hexToRgb(cleaned);
  let alpha = 1;
  if (cleaned.length === 4) {
    alpha = Number.parseInt(`${cleaned[3]}${cleaned[3]}`, 16) / 255;
  }
  else if (cleaned.length === 8) {
    alpha = Number.parseInt(cleaned.slice(-2), 16) / 255;
  }
  return {
    source: token.trim(),
    hex: rgbToHex(rgb[0], rgb[1], rgb[2]),
    rgb,
    hsl: rgbToHsl(rgb[0], rgb[1], rgb[2]),
    alpha,
  };
}

/** 从 'rgb(r,g,b)' / 'rgba(r,g,b,a)' 构建 ParsedColor */
export function parseRgbToken(token: string): ParsedColor | null {
  const match = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(token.trim());
  if (!match)
    return null;
  const rgb: [number, number, number] = [
    Math.max(0, Math.min(255, Number(match[1]))),
    Math.max(0, Math.min(255, Number(match[2]))),
    Math.max(0, Math.min(255, Number(match[3]))),
  ];
  return {
    source: token.trim(),
    hex: rgbToHex(rgb[0], rgb[1], rgb[2]),
    rgb,
    hsl: rgbToHsl(rgb[0], rgb[1], rgb[2]),
    alpha: match[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(match[4]))),
  };
}

/** 从 'hsl(h,s%,l%)' / 'hsla(h,s%,l%,a)' 构建 ParsedColor */
export function parseHslToken(token: string): ParsedColor | null {
  const match = /^hsla?\(\s*([\d.]+)(?:deg)?\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(
    token.trim(),
  );
  if (!match)
    return null;
  const hsl: [number, number, number] = [
    ((Number(match[1]) % 360) + 360) % 360,
    Math.max(0, Math.min(100, Number(match[2]))),
    Math.max(0, Math.min(100, Number(match[3]))),
  ];
  const rgb = hslToRgb(hsl[0], hsl[1], hsl[2]);
  return {
    source: token.trim(),
    hex: rgbToHex(rgb[0], rgb[1], rgb[2]),
    rgb,
    hsl,
    alpha: match[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(match[4]))),
  };
}

/** 将输入文本拆分为颜色候选 token（空白/分号切分；逗号仅在非函数式内部切分） */
export function extractColorTokens(input: string): string[] {
  const tokens: string[] = [];
  for (const chunk of input.split(/[\s;；]+/)) {
    const trimmed = chunk.trim();
    if (!trimmed)
      continue;
    if (/^(?:rgba?|hsla?)\(/i.test(trimmed)) {
      // rgb()/hsl() 内部逗号需保留，整体作为单个 token
      tokens.push(trimmed);
    }
    else {
      for (const sub of trimmed.split(/[,，]+/)) {
        if (sub.trim())
          tokens.push(sub.trim());
      }
    }
  }
  return tokens;
}

/** 单个 token → ParsedColor（支持 hex / rgb / hsl / CSS 命名颜色 / 裸 hex） */
export function parseColorToken(token: string): ParsedColor | null {
  const trimmed = token.trim();
  if (!trimmed)
    return null;
  if (trimmed.startsWith('#'))
    return parseHexToken(trimmed);

  const rgbResult = parseRgbToken(trimmed);
  if (rgbResult)
    return rgbResult;
  const hslResult = parseHslToken(trimmed);
  if (hslResult)
    return hslResult;

  const namedHex = CSS_NAMED_COLORS[trimmed.toLowerCase()];
  if (namedHex) {
    const named = parseHexToken(namedHex);
    if (named)
      return { ...named, source: trimmed, name: trimmed.toLowerCase() };
  }

  if (/^[0-9a-f]{6}$|^[0-9a-f]{8}$/i.test(trimmed))
    return parseHexToken(trimmed);
  return null;
}

/** 解析输入文本中全部有效颜色 */
export function parseColors(input: string): ParsedColor[] {
  const result: ParsedColor[] = [];
  const seen = new Set<string>();
  for (const token of extractColorTokens(input)) {
    const color = parseColorToken(token);
    if (!color)
      continue;
    if (seen.has(color.hex))
      continue;
    seen.add(color.hex);
    result.push(color);
  }
  return result;
}

/** 排序副本：按相对亮度从深到浅 */
export function sortByLuminance(colors: readonly ParsedColor[]): ParsedColor[] {
  return [...colors].sort((a, b) => relativeLuminance(a.rgb) - relativeLuminance(b.rgb));
}

/** 计算两色对比度并推导 WCAG 等级 */
export function buildContrastPair(fg: ParsedColor, bg: ParsedColor): { ratio: number, level: ContrastLevel } {
  const ratio = contrastRatio(fg.rgb, bg.rgb);
  return { ratio, level: getContrastLevel(ratio) };
}
