// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { AFTER_CAPTURE_DEFAULT, parseAfterCaptureMode } from '../types';

describe('parseAfterCaptureMode', () => {
  it('defaults to overlay for empty or unknown values', () => {
    expect(parseAfterCaptureMode(null)).toBe(AFTER_CAPTURE_DEFAULT);
    expect(parseAfterCaptureMode(undefined)).toBe('overlay');
    expect(parseAfterCaptureMode('')).toBe('overlay');
    expect(parseAfterCaptureMode('unknown')).toBe('overlay');
  });

  it('accepts overlay and clipboard', () => {
    expect(parseAfterCaptureMode('overlay')).toBe('overlay');
    expect(parseAfterCaptureMode('clipboard')).toBe('clipboard');
  });

  it('falls back to overlay for the removed editor mode', () => {
    expect(parseAfterCaptureMode('editor')).toBe('overlay');
  });
});
