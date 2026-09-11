// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { computeCropRegion } from '../screenshotSelectUtils';

describe('computeCropRegion', () => {
  it('maps logical selection to physical pixels at 2x', () => {
    const region = computeCropRegion({ l: 100, t: 50, w: 200, h: 100 }, 3024, 1964, 1512, 982);
    expect(region).toEqual({ x: 200, y: 100, width: 400, height: 200 });
  });

  it('maps logical selection at 1x without scaling', () => {
    const region = computeCropRegion({ l: 10, t: 20, w: 300, h: 400 }, 1440, 900, 1440, 900);
    expect(region).toEqual({ x: 10, y: 20, width: 300, height: 400 });
  });

  it('clamps to image bounds when selection overflows', () => {
    const region = computeCropRegion({ l: 1400, t: 850, w: 400, h: 300 }, 1440, 900, 1440, 900);
    expect(region).toEqual({ x: 1400, y: 850, width: 40, height: 50 });
  });

  it('never produces empty crop for a valid selection', () => {
    const region = computeCropRegion({ l: 1438, t: 898, w: 3, h: 3 }, 1440, 900, 1440, 900);
    expect(region.width).toBeGreaterThanOrEqual(1);
    expect(region.height).toBeGreaterThanOrEqual(1);
  });

  it('clamps negative origin to zero', () => {
    const region = computeCropRegion({ l: -20, t: -30, w: 100, h: 80 }, 1440, 900, 1440, 900);
    expect(region).toEqual({ x: 0, y: 0, width: 100, height: 80 });
  });
});
