// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { AFTER_CAPTURE_DEFAULT, EDITOR_PLACEMENT_DEFAULT, parseAfterCaptureMode, parseEditorPlacement } from '../types';

describe('parseAfterCaptureMode', () => {
  it('defaults to overlay for empty or unknown values', () => {
    expect(parseAfterCaptureMode(null)).toBe(AFTER_CAPTURE_DEFAULT);
    expect(parseAfterCaptureMode(undefined)).toBe('overlay');
    expect(parseAfterCaptureMode('')).toBe('overlay');
    expect(parseAfterCaptureMode('unknown')).toBe('overlay');
  });

  it('accepts overlay, editor, and clipboard', () => {
    expect(parseAfterCaptureMode('overlay')).toBe('overlay');
    expect(parseAfterCaptureMode('editor')).toBe('editor');
    expect(parseAfterCaptureMode('clipboard')).toBe('clipboard');
  });
});

describe('parseEditorPlacement', () => {
  it('defaults to center', () => {
    expect(parseEditorPlacement(null)).toBe(EDITOR_PLACEMENT_DEFAULT);
    expect(parseEditorPlacement(undefined)).toBe('center');
    expect(parseEditorPlacement('')).toBe('center');
    expect(parseEditorPlacement('unknown')).toBe('center');
  });

  it('accepts center and inplace', () => {
    expect(parseEditorPlacement('center')).toBe('center');
    expect(parseEditorPlacement('inplace')).toBe('inplace');
  });
});
