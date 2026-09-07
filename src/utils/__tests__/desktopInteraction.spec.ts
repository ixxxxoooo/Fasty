// @author ixxxxoooo
import { describe, it, expect } from 'vitest';
import { isForbiddenDesktopKey } from '../desktopInteraction';

describe('desktopInteraction', () => {
  it('应拦截刷新快捷键 (Cmd+R, Ctrl+R, F5)', () => {
    // Cmd+R
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'r', metaKey: true }),
      ),
    ).toBe(true);

    // Ctrl+R
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'r', ctrlKey: true }),
      ),
    ).toBe(true);

    // F5
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'F5' }),
      ),
    ).toBe(true);
  });

  it('应拦截开发者工具与检查元素快捷键', () => {
    // Cmd+Option+I
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'i', metaKey: true, altKey: true }),
      ),
    ).toBe(true);

    // Cmd+Option+J
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'j', metaKey: true, altKey: true }),
      ),
    ).toBe(true);

    // Ctrl+Shift+I
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'I', ctrlKey: true, shiftKey: true }),
      ),
    ).toBe(true);

    // F12
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'F12' }),
      ),
    ).toBe(true);
  });

  it('应拦截查看源码快捷键 (Cmd+U / Ctrl+U)', () => {
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'u', metaKey: true }),
      ),
    ).toBe(true);
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'u', ctrlKey: true }),
      ),
    ).toBe(true);
  });

  it('严禁拦截标准编辑快捷键 (Cmd+C, Cmd+V, Cmd+A, Cmd+X, Cmd+Z)', () => {
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'c', metaKey: true }),
      ),
    ).toBe(false);

    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'v', metaKey: true }),
      ),
    ).toBe(false);

    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'a', metaKey: true }),
      ),
    ).toBe(false);

    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'x', metaKey: true }),
      ),
    ).toBe(false);

    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'z', metaKey: true }),
      ),
    ).toBe(false);
  });

  it('严禁拦截普通输入与导航操作', () => {
    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'Enter' }),
      ),
    ).toBe(false);

    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'Escape' }),
      ),
    ).toBe(false);

    expect(
      isForbiddenDesktopKey(
        new KeyboardEvent('keydown', { key: 'a' }),
      ),
    ).toBe(false);
  });
});
