// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { looksLikeJsonPayload } from '../jsonPayload';

describe('looksLikeJsonPayload', () => {
  it('识别对象与数组形态', () => {
    expect(looksLikeJsonPayload('{"a":1}')).toBe(true);
    expect(looksLikeJsonPayload('  [{"id":1},{"id":2}]  ')).toBe(true);
  });

  it('拒绝普通关键词与空串', () => {
    expect(looksLikeJsonPayload('json')).toBe(false);
    expect(looksLikeJsonPayload('[todo]')).toBe(false);
    expect(looksLikeJsonPayload('')).toBe(false);
    expect(looksLikeJsonPayload('{')).toBe(false);
  });
});
