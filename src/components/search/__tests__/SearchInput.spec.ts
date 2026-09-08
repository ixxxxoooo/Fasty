// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import SearchInput from '../SearchInput.vue';

describe('searchInput', () => {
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

  /** 测试粘贴图片胶囊标签渲染与占位符切换 */
  it('传入 pastedImage 时应显示图片徽章并切换占位提示', () => {
    const wrapper = mountWithI18n(SearchInput, {
      props: {
        modelValue: '',
        pastedImage: {
          dataUrl: 'data:image/png;base64,mock',
          width: 100,
          height: 100,
        },
      },
    });

    expect(wrapper.find('.pasted-image-chip').exists()).toBe(true);
    expect(wrapper.find('.chip-thumb').attributes('src')).toBe('data:image/png;base64,mock');
    expect(wrapper.find('input').attributes('placeholder')).toContain('选择图片操作');
  });

  /** 测试点击图片胶囊移除按钮触发 clearImage */
  it('点击图片胶囊移除按钮应派发 clearImage 事件', async () => {
    const wrapper = mountWithI18n(SearchInput, {
      props: {
        modelValue: '',
        pastedImage: {
          dataUrl: 'data:image/png;base64,mock',
        },
      },
    });

    const removeBtn = wrapper.find('.chip-remove-btn');
    expect(removeBtn.exists()).toBe(true);
    await removeBtn.trigger('click');

    expect(wrapper.emitted('clearImage')).toBeTruthy();
  });

  /** 测试输入框为空时按退格清除图片 */
  it('输入框为空且存在图片时，按下 Backspace 应触发 clearImage', async () => {
    const wrapper = mountWithI18n(SearchInput, {
      props: {
        modelValue: '',
        pastedImage: {
          dataUrl: 'data:image/png;base64,mock',
        },
      },
    });

    const input = wrapper.find('input');
    await input.trigger('keydown', { key: 'Backspace' });

    expect(wrapper.emitted('clearImage')).toBeTruthy();
  });

  /** 测试输入框具备 search-input 类与 getInputElement 暴露方法 */
  it('应具备 search-input 类并能通过 getInputElement 获取原生 input 元素', () => {
    const wrapper = mountWithI18n(SearchInput, {
      props: { modelValue: '' },
    });

    const input = wrapper.find('input');
    expect(input.classes()).toContain('search-input');
    const exposed = wrapper.vm as unknown as { getInputElement: () => HTMLInputElement | undefined };
    expect(exposed.getInputElement()).toBe(input.element);
  });
});
