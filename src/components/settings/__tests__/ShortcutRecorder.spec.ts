import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import ShortcutRecorder from '../ShortcutRecorder.vue';

/** Mock Tauri invoke（录制时挂起全局快捷键） */
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
}));

/** 派发键盘事件到 window */
function pressKey(eventInit: KeyboardEventInit) {
  window.dispatchEvent(new KeyboardEvent('keydown', eventInit));
}

describe('shortcutRecorder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** 测试渲染当前快捷键 */
  it('应渲染当前快捷键', () => {
    const wrapper = mountWithI18n(ShortcutRecorder, {
      props: { modelValue: 'Command+Shift+K' },
    });
    expect(wrapper.find('.recorder-keys').text()).toContain('K');
  });

  /** 测试空值时显示占位文本 */
  it('空值应显示占位文本', () => {
    const wrapper = mountWithI18n(ShortcutRecorder, {
      props: { modelValue: '', placeholder: '未设置' },
    });
    expect(wrapper.find('.recorder-keys').text()).toContain('未设置');
  });

  /** 测试录制 Command+K */
  it('点击后按下 Command+K 应提交快捷键', async () => {
    const wrapper = mountWithI18n(ShortcutRecorder, {
      props: { modelValue: '' },
    });
    await wrapper.find('.recorder-btn').trigger('click');
    // 监听在 await invoke 之前已注册，无需等 flushPromises 也能捕获
    pressKey({ key: 'k', code: 'KeyK', metaKey: true, keyCode: 75 });
    await vi.waitFor(() => {
      expect(wrapper.emitted('update:modelValue')).toBeTruthy();
    });
    expect(wrapper.emitted('update:modelValue')![0]).toEqual(['Command+K']);
  });

  /** 即使挂起快捷键的 invoke 较慢，也应能录到按键 */
  it('invoke 未完成时按下按键仍应录制成功', async () => {
    const { invoke } = await import('@tauri-apps/api/core');
    let resolveSuspend: (() => void) | undefined;
    vi.mocked(invoke).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSuspend = resolve;
        }),
    );

    const wrapper = mountWithI18n(ShortcutRecorder, {
      props: { modelValue: '' },
    });
    await wrapper.find('.recorder-btn').trigger('click');
    // 故意不 await flushPromises：模拟 invoke 挂起期间用户已按键
    pressKey({ key: 'b', code: 'KeyB', altKey: true });
    await vi.waitFor(() => {
      expect(wrapper.emitted('update:modelValue')).toBeTruthy();
    });
    expect(wrapper.emitted('update:modelValue')![0]).toEqual(['Option+B']);
    resolveSuspend?.();
    await flushPromises();
  });

  /** 测试录制 Option+Space */
  it('应支持 Option 修饰键', async () => {
    const wrapper = mountWithI18n(ShortcutRecorder, {
      props: { modelValue: '' },
    });
    await wrapper.find('.recorder-btn').trigger('click');
    // 等待录制监听注册完成（startRecording 内部 await invoke）
    await flushPromises();

    pressKey({ key: ' ', code: 'Space', altKey: true });
    await vi.waitFor(() => {
      expect(wrapper.emitted('update:modelValue')).toBeTruthy();
    });
    expect(wrapper.emitted('update:modelValue')![0]).toEqual(['Option+Space']);
  });

  /** 测试无修饰键时不提交 */
  it('仅按下单键（无修饰键）不应提交', async () => {
    const wrapper = mountWithI18n(ShortcutRecorder, {
      props: { modelValue: '' },
    });
    await wrapper.find('.recorder-btn').trigger('click');
    // 等待录制监听注册完成
    await flushPromises();

    pressKey({ key: 'a', code: 'KeyA', keyCode: 65 });
    expect(wrapper.emitted('update:modelValue')).toBeFalsy();

    // 录制状态应保持，可继续按下合法组合
    pressKey({ key: 'a', code: 'KeyA', metaKey: true });
    await vi.waitFor(() => {
      expect(wrapper.emitted('update:modelValue')).toBeTruthy();
    });
  });

  /** 测试 Esc 取消录制 */
  it('录制中按 Esc 应取消', async () => {
    const wrapper = mountWithI18n(ShortcutRecorder, {
      props: { modelValue: '' },
    });
    await wrapper.find('.recorder-btn').trigger('click');
    // 等待录制监听注册完成
    await flushPromises();

    pressKey({ key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(wrapper.emitted('update:modelValue')).toBeFalsy();
    // 取消后应退出录制状态
    await nextTick();
    expect(wrapper.find('.recorder-btn').classes()).not.toContain('recording');
  });

  /** 测试清除按钮 */
  it('允许清除时点击清除应提交空字符串', async () => {
    const wrapper = mountWithI18n(ShortcutRecorder, {
      props: { modelValue: 'Command+K', allowClear: true },
    });
    await wrapper.find('.clear-btn').trigger('click');
    expect(wrapper.emitted('update:modelValue')![0]).toEqual(['']);
  });

  /** 测试不允许清除时不显示清除按钮 */
  it('不允许清除时不应显示清除按钮', () => {
    const wrapper = mountWithI18n(ShortcutRecorder, {
      props: { modelValue: 'Command+K' },
    });
    expect(wrapper.find('.clear-btn').exists()).toBe(false);
  });
});
