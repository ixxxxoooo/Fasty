// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import {
  clampUserScale,
  computeBaseSize,
  computeDisplaySize,
  computeFitScale,
  computePixelSize,
  sanitizeDpr,
} from '../screenshotViewMetrics';

describe('screenshotViewMetrics', () => {
  it('sanitizeDpr 对非法值回退为 1', () => {
    expect(sanitizeDpr(0)).toBe(1);
    expect(sanitizeDpr(Number.NaN)).toBe(1);
    expect(sanitizeDpr(-2)).toBe(1);
    expect(sanitizeDpr(2)).toBe(2);
  });

  it('retina 原图按 DPR 折算逻辑尺寸', () => {
    expect(computeBaseSize(2000, 1000, 2)).toEqual({ width: 1000, height: 500 });
    expect(computeBaseSize(0, 0, 2)).toEqual({ width: 0, height: 0 });
  });

  it('适配比例：小图不放大，大图缩小到容器内', () => {
    expect(computeFitScale({ width: 100, height: 100 }, { width: 800, height: 600 })).toBe(1);
    const fit = computeFitScale({ width: 1000, height: 500 }, { width: 520, height: 400 });
    expect(fit).toBeCloseTo(0.5, 5);
  });

  it('适配比例：基准为空返回 1，极端小容器有下限', () => {
    expect(computeFitScale({ width: 0, height: 0 }, { width: 800, height: 600 })).toBe(1);
    expect(computeFitScale({ width: 100000, height: 100000 }, { width: 10, height: 10 })).toBe(0.01);
  });

  it('显示尺寸与像素尺寸', () => {
    const display = computeDisplaySize({ width: 1000, height: 500 }, 0.5, 2);
    expect(display).toEqual({ width: 1000, height: 500 });
    expect(computePixelSize(display, 2)).toEqual({ width: 2000, height: 1000 });
  });

  it('用户缩放被限制在合理范围', () => {
    expect(clampUserScale(0.01)).toBe(0.1);
    expect(clampUserScale(100)).toBe(8);
    expect(clampUserScale(3)).toBe(3);
  });
});
