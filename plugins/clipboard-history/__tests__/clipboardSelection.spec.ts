// @author ixxxxoooo
import type { ClipboardEntry } from '@/types';
import { describe, expect, it } from 'vitest';
import { isSameEntryList, mergeBackgroundEntries, resolveSelectedId } from '../clipboardSelection';

function e(id: number, createdAt = 't0', extra: Partial<ClipboardEntry> = {}): ClipboardEntry {
  return {
    id,
    content: `c${id}`,
    content_type: 'text',
    source_app: null,
    is_pinned: 0,
    is_favorited: 0,
    created_at: createdAt,
    ...extra,
  } as ClipboardEntry;
}

describe('mergeBackgroundEntries', () => {
  it('新条目放最前，其余顺序不变', () => {
    const merged = mergeBackgroundEntries([e(1), e(2)], [e(9, 't1'), e(1), e(2)], 2);
    expect(merged.map(x => x.id)).toEqual([9, 1, 2]);
  });
  it('非选中项被重新复制时上移到最前', () => {
    const merged = mergeBackgroundEntries([e(1), e(2), e(3)], [e(3, 't9'), e(1), e(2)], 1);
    expect(merged.map(x => x.id)).toEqual([3, 1, 2]);
  });
  it('选中项被重新复制时留在原位', () => {
    const merged = mergeBackgroundEntries([e(1), e(2), e(3)], [e(3, 't9'), e(1), e(2)], 3);
    expect(merged.map(x => x.id)).toEqual([1, 2, 3]);
    expect(merged[2].created_at).toBe('t9');
  });
  it('已删除的条目被移除，字段变化原地更新', () => {
    const merged = mergeBackgroundEntries([e(1), e(2), e(3)], [e(1, 't0', { is_favorited: true }), e(3)], 1);
    expect(merged.map(x => x.id)).toEqual([1, 3]);
    expect(merged[0].is_favorited).toBe(true);
  });
});

describe('resolveSelectedId', () => {
  it('原选中项仍在则保持', () => {
    expect(resolveSelectedId([e(1), e(2)], 2, 1)).toBe(2);
  });
  it('原选中项消失则选原位置的下一项，到末尾则选最后一项', () => {
    expect(resolveSelectedId([e(1), e(3)], 2, 1)).toBe(3);
    expect(resolveSelectedId([e(1)], 2, 1)).toBe(1);
  });
  it('空列表返回 null', () => {
    expect(resolveSelectedId([], 1, 0)).toBeNull();
  });
});

describe('isSameEntryList', () => {
  it('内容一致为 true，字段变化为 false', () => {
    expect(isSameEntryList([e(1)], [e(1)])).toBe(true);
    expect(isSameEntryList([e(1)], [e(1, 't0', { is_favorited: true })])).toBe(false);
    expect(isSameEntryList([e(1)], [e(1), e(2)])).toBe(false);
  });
});
