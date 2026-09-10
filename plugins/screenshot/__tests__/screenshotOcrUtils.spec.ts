// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { clampOcrPanelWidth, OCR_PANEL_DEFAULT_W, OCR_PANEL_MAX_W, OCR_PANEL_MIN_W } from '../screenshotOcrUtils';

describe('screenshotOcrUtils', () => {
  it('合法宽度原样返回（取整）', () => {
    expect(clampOcrPanelWidth(280)).toBe(280);
    expect(clampOcrPanelWidth(280.6)).toBe(281);
  });

  it('小于最小值时钳制到 MIN', () => {
    expect(clampOcrPanelWidth(10)).toBe(OCR_PANEL_MIN_W);
  });

  it('大于最大值时钳制到 MAX', () => {
    expect(clampOcrPanelWidth(9999)).toBe(OCR_PANEL_MAX_W);
  });

  it('非法数值回退到默认宽度', () => {
    expect(clampOcrPanelWidth(Number.NaN)).toBe(OCR_PANEL_DEFAULT_W);
    expect(clampOcrPanelWidth(Number.POSITIVE_INFINITY)).toBe(OCR_PANEL_DEFAULT_W);
  });
});
