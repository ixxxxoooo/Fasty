// @author ixxxxoooo
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import SearchInput from '../SearchInput.vue';

describe('SearchInput', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** 测试组件渲染 */
  it('应正确渲染搜索输入框', () => {
    const wrapper = mountWithI18n(SearchInput, {
      props: { modelValue: '' },
    });

    expect(wrapper.find('input').exists()).toBe(true);
    expect(wrapper.find('input').attributes('placeholder')).toBe('搜索工具、命令...');
  });

  /** 测试输入事件 */
  it('输入时应触发 update:modelValue 事件', async () => {
    const wrapper = mountWithI18n(SearchInput, {
      props: { modelValue: '' },
    });

    const input = wrapper.find('input');
    await input.setValue('json');

    expect(wrapper.emitted('update:modelValue')).toBeTruthy();
    expect(wrapper.emitted('update:modelValue')![0]).toEqual(['json']);
  });

  /** 测试自动聚焦 */
  it('挂载后应自动聚焦输入框', async () => {
    const focusSpy = vi.spyOn(HTMLInputElement.prototype, 'focus');

    mountWithI18n(SearchInput, {
      props: { modelValue: '', autofocus: true },
      attachTo: document.body,
    });

    expect(focusSpy).toHaveBeenCalled();
    focusSpy.mockRestore();
  });

  /** 测试自定义 placeholder */
  it('应支持自定义 placeholder', () => {
    const wrapper = mountWithI18n(SearchInput, {
      props: {
        modelValue: '',
        placeholder: '自定义占位符',
      },
    });

    expect(wrapper.find('input').attributes('placeholder')).toBe('自定义占位符');
  });
});
