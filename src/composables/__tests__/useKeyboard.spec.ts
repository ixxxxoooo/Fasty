// @author ixxxxoooo
import { afterEach, describe, expect, it, vi } from 'vitest';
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

describe('useKeyboard composable', () => {
  it('在 KeepAlive 组件被 deactivated 时应停止响应，重新 activated 后恢复响应', async () => {
    const { mount } = await import('@vue/test-utils');
    const { defineComponent, h, ref, KeepAlive } = await import('vue');
    const { useKeyboard } = await import('../useKeyboard');

    const handler = vi.fn();

    const ChildComponent = defineComponent({
      name: 'ChildComponent',
      setup() {
        useKeyboard([
          {
            key: 'Enter',
            handler,
          },
        ]);
        return () => h('div', 'Child');
      },
    });

    const showChild = ref(true);
    const ParentComponent = defineComponent({
      setup() {
        return () =>
          h('div', [
            h(
              KeepAlive,
              null,
              showChild.value ? h(ChildComponent, { key: 'child' }) : h('div', { key: 'other' }, 'Other'),
            ),
          ]);
      },
    });

    const wrapper = mount(ParentComponent, { attachTo: document.body });
    await wrapper.vm.$nextTick();

    // 活跃状态下按下 Enter，应当触发 handler
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(handler).toHaveBeenCalledTimes(1);

    // 切换离开 ChildComponent，进入 deactivated 状态
    showChild.value = false;
    await wrapper.vm.$nextTick();

    // 非活跃状态下按下 Enter，绝不应当触发 handler
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(handler).toHaveBeenCalledTimes(1);

    // 切换切回 ChildComponent，重新进入 activated 状态
    showChild.value = true;
    await wrapper.vm.$nextTick();

    // 重新活跃后按下 Enter，应当恢复响应
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(handler).toHaveBeenCalledTimes(2);

    wrapper.unmount();
  });
});
