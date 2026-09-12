// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import {
  detectTranslatePair,
  fitFontSize,
  inflateTranslateBox,
  isMostlyChinese,
  mapPool,
  wrapTextLines,
} from '../screenshotTranslateUtils';

function mockCtx(widths: Record<string, number> = {}) {
  return {
    font: '',
    measureText: (text: string) => ({ width: widths[text] ?? text.length * 8 }),
  } as unknown as CanvasRenderingContext2D;
}

describe('screenshotTranslateUtils', () => {
  it('detects translate target as Chinese', () => {
    expect(detectTranslatePair('你好世界')).toEqual({ from: 'zh-CN', to: 'zh-CN' });
    expect(detectTranslatePair('Hello world')).toEqual({ from: 'auto', to: 'zh-CN' });
  });

  it('detects mostly Chinese text', () => {
    expect(isMostlyChinese('你好世界')).toBe(true);
    expect(isMostlyChinese('Hello world')).toBe(false);
  });

  it('wraps text to the available width', () => {
    const ctx = mockCtx();
    const lines = wrapTextLines(ctx, 'abcdefghij', 40);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe('abcdefghij');
  });

  it('fits font size into a box with larger defaults', () => {
    const ctx = mockCtx();
    const { fontSize, lines } = fitFontSize(ctx, 'Hi', 120, 40);
    expect(fontSize).toBeGreaterThanOrEqual(12);
    expect(lines.length).toBeGreaterThan(0);
  });

  it('inflates translate boxes for larger text', () => {
    const box = inflateTranslateBox(10, 20, 100, 30);
    expect(box.width).toBeGreaterThan(100);
    expect(box.height).toBeGreaterThan(30);
    expect(box.x).toBeLessThan(10);
    expect(box.y).toBeLessThan(20);
  });

  it('mapPool preserves order with concurrency', async () => {
    const out = await mapPool([1, 2, 3, 4], 2, async n => n * 10);
    expect(out).toEqual([10, 20, 30, 40]);
  });
});
