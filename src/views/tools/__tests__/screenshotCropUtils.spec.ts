// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { MIN_CROP_SIZE_PX, normalizeCropRect } from '../screenshotCropUtils';

describe('normalizeCropRect', () => {
  it('normalizes inverted drag and clamps to image bounds', () => {
    expect(normalizeCropRect(120, 80, 20, 10, 200, 100)).toEqual({
      x: 20,
      y: 10,
      width: 100,
      height: 70,
    });
  });

  it('rejects selections smaller than minimum', () => {
    expect(normalizeCropRect(0, 0, MIN_CROP_SIZE_PX - 1, 40, 200, 100)).toBeNull();
    expect(normalizeCropRect(0, 0, 40, MIN_CROP_SIZE_PX - 1, 200, 100)).toBeNull();
  });

  it('clamps overflow outside the image', () => {
    expect(normalizeCropRect(-20, -10, 250, 180, 200, 100)).toEqual({
      x: 0,
      y: 0,
      width: 200,
      height: 100,
    });
  });
});
