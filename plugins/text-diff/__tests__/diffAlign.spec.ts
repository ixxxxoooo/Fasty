// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { buildSideRows, formatDiffText, inlineParts, lcsDiff, splitLines, summarizeRows } from '../diffAlign';

describe('diffAlign', () => {
  it('splitLines：空文本为 0 行', () => {
    expect(splitLines('')).toEqual([]);
    expect(splitLines('a\nb')).toEqual(['a', 'b']);
  });

  it('lcsDiff：识别删除与新增', () => {
    const d = lcsDiff(['a', 'b', 'c'], ['a', 'c', 'd']);
    expect(d.map(e => e.op + e.text)).toEqual(['=a', '-b', '=c', '+d']);
  });

  it('inlineParts：仅标出中段变化', () => {
    const [l, r] = inlineParts('version: 0.8.0', 'version: 0.9.0');
    expect(l).toEqual({ pre: 'version: 0.', mid: '8', post: '.0' });
    expect(r).toEqual({ pre: 'version: 0.', mid: '9', post: '.0' });
  });

  it('buildSideRows：同一变更块内删除与新增并排为 mod', () => {
    const rows = buildSideRows('a\nold\nz', 'a\nnew\nz');
    expect(rows.map(r => r.kind)).toEqual(['same', 'mod', 'same']);
    expect(rows[1].left).toBe('old');
    expect(rows[1].right).toBe('new');
    expect(rows[1].leftNo).toBe(2);
    expect(rows[1].rightNo).toBe(2);
  });

  it('buildSideRows：多余的行单独成 add / del，缺失侧行号为空', () => {
    const rows = buildSideRows('a', 'a\nb\nc');
    expect(rows.map(r => r.kind)).toEqual(['same', 'add', 'add']);
    expect(rows[1].left).toBeNull();
    expect(rows[1].leftNo).toBeNull();
    expect(rows[2].rightNo).toBe(3);
  });

  it('buildSideRows：行 id 唯一', () => {
    const rows = buildSideRows('1\n2\n3', '1\nx\n3\n4');
    expect(new Set(rows.map(r => r.id)).size).toBe(rows.length);
  });

  it('summarizeRows：修改行同时计入新增与删除', () => {
    const rows = buildSideRows('a\nold\nz', 'a\nnew\nz\nq');
    expect(summarizeRows(rows)).toEqual({ added: 2, removed: 1, same: 2 });
  });

  it('formatDiffText：输出统一 Diff', () => {
    const rows = buildSideRows('a\nold', 'a\nnew');
    expect(formatDiffText(rows)).toBe('  a\n- old\n+ new');
  });

  it('超大输入退化为整块替换，不抛错', () => {
    const big = Array.from({ length: 2500 }, (_, i) => `l${i}`);
    const other = Array.from({ length: 2500 }, (_, i) => `x${i}`);
    const d = lcsDiff(big, other);
    expect(d.filter(e => e.op === '-')).toHaveLength(2500);
    expect(d.filter(e => e.op === '+')).toHaveLength(2500);
  });
});
