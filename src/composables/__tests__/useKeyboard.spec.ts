// @author ixxxxoooo
import { describe, it, expect, vi, afterEach } from 'vitest';
import { formatShortcut } from '../useKeyboard';

describe('formatShortcut', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** 测试修饰键（Mac） */
  it('应格式化常用修饰键（Mac）', () => {
    Object.defineProperty(navigator, 'platform', {
      value: 'MacIntel',
      configurable: true,
    });
    expect(formatShortcut('meta+k')).toBe('⌘K');
    expect(formatShortcut('Command+Shift+K')).toBe('⌘⇧K');
    expect(formatShortcut('Control+Alt+K')).toBe('⌃⌥K');
    expect(formatShortcut('Option+Space')).toBe('⌥␣');
    expect(formatShortcut('commandorcontrol+k')).toBe('⌘K');
  });

  /** 测试规范化格式（后端返回） */
  it('应格式化规范化格式（如 alt+Space / shift+super+KeyK）', () => {
    expect(formatShortcut('alt+Space')).toBe('⌥␣');
    expect(formatShortcut('shift+super+KeyK')).toBe('⇧⌘K');
    expect(formatShortcut('super+KeyA')).toBe('⌘A');
    expect(formatShortcut('control+Digit1')).toBe('⌃1');
    expect(formatShortcut('command+Comma')).toBe('⌘,');
  });

  /** 测试特殊键 */
  it('应格式化方向键与功能键', () => {
    expect(formatShortcut('meta+ArrowUp')).toBe('⌘↑');
    expect(formatShortcut('alt+ArrowDown')).toBe('⌥↓');
    expect(formatShortcut('command+F1')).toBe('⌘F1');
    expect(formatShortcut('meta+Enter')).toBe('⌘↵');
    expect(formatShortcut('meta+Escape')).toBe('⌘Esc');
  });

  /** 测试纯展示键 */
  it('应保留无修饰键的展示', () => {
    expect(formatShortcut('Escape')).toBe('Esc');
    expect(formatShortcut('Space')).toBe('␣');
  });
});