// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { buildMosaicCache, drawArrow, hitTestText, measureTextBounds } from '../screenshotDrawUtils';

function mockCtx(overrides: Record<string, unknown> = {}) {
  return {
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    measureText: vi.fn(() => ({ width: 40 })),
    font: '',
    lineWidth: 1,
    ...overrides,
  } as unknown as CanvasRenderingContext2D;
}

describe('screenshotDrawUtils', () => {
  it('drawArrow tapered fills a wedge polygon', () => {
    const ctx = mockCtx();
    drawArrow(ctx, 0, 0, 100, 0, 3, 'tapered', 1);
    expect(ctx.fill).toHaveBeenCalled();
    expect(ctx.closePath).toHaveBeenCalled();
  });

  it('drawArrow classic strokes shaft and wings', () => {
    const ctx = mockCtx();
    drawArrow(ctx, 0, 0, 80, 0, 2, 'classic', 1);
    expect(ctx.stroke).toHaveBeenCalled();
  });

  it('buildMosaicCache accepts source dimensions', () => {
    const source = {
      width: 40,
      height: 20,
    } as HTMLCanvasElement;
    // jsdom 无真实 2d，仅校验入口不抛；有上下文时产出等大画布
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      imageSmoothingEnabled: false,
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const mosaic = buildMosaicCache(source, 8);
    expect(mosaic.width).toBe(40);
    expect(mosaic.height).toBe(20);
    spy.mockRestore();
  });

  it('hitTestText uses measured bounds around baseline', () => {
    const ctx = mockCtx();
    const shape = {
      type: 'text' as const,
      x: 10,
      y: 50,
      color: '#000',
      lineWidth: 1,
      text: 'Hi',
      fontSize: 16,
    };
    const box = measureTextBounds(ctx, shape, 1);
    expect(box.y).toBe(34);
    expect(hitTestText(ctx, shape, 20, 40)).toBe(true);
    expect(hitTestText(ctx, shape, 200, 200)).toBe(false);
  });
});
