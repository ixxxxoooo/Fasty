import type { VueWrapper } from '@vue/test-utils';
import type { Component } from 'vue';
import { mount } from '@vue/test-utils';
// @author ixxxxoooo
import { afterEach, describe, expect, it } from 'vitest';
import AppSelect from '../AppSelect.vue';

/** 测试选项 */
const options = [
  { value: 'a', label: '选项 A' },
  { value: 'b', label: '选项 B' },
  { value: 'c', label: '选项 C' },
];

/** 收集已挂载组件以便用例间清理（Teleport 浮层会残留在 body） */
const wrappers: VueWrapper[] = [];

/** 清理上一个用例遗留的挂载组件与 Teleport 浮层 */
afterEach(() => {
  wrappers.forEach(w => w.unmount());
  wrappers.length = 0;
  // 清理所有残留的浮层（唯一 ID 前缀匹配）
  document.querySelectorAll('.app-select-dropdown').forEach(el => el.remove());
});

describe('appSelect', () => {
  /** 挂载并登记以自动清理 */
  function mountSelect(props: Record<string, unknown>) {
    const w = mount(AppSelect as unknown as Component, { props });
    wrappers.push(w);
    return w;
  }

  /** 找到 Teleport 浮层 */
  function findMenu(): HTMLDivElement | null {
    return document.querySelector('.app-select-dropdown');
  }

  /** 渲染当前选中项 */
  it('应显示当前选中项的标签', () => {
    const wrapper = mountSelect({ modelValue: 'b', options });
    expect(wrapper.find('.app-select__label').text()).toBe('选项 B');
  });

  /** 空值时显示占位文本 */
  it('空值应显示占位文本', () => {
    const wrapper = mountSelect({ modelValue: '', options, placeholder: '请选择' });
    expect(wrapper.find('.app-select__label').text()).toBe('请选择');
  });

  /** 点击展开并选择 */
  it('点击展开后选择选项应触发 update:modelValue', async () => {
    const wrapper = mountSelect({ modelValue: 'a', options });
    await wrapper.find('.app-select__trigger').trigger('click');
    const menu = findMenu();
    expect(menu).not.toBeNull();
    const optionBtns = menu!.querySelectorAll('.app-select-dropdown__option');
    (optionBtns[2] as HTMLElement).click();
    await wrapper.vm.$nextTick();
    expect(wrapper.emitted('update:modelValue')![0]).toEqual(['c']);
  });

  /** 点击外部关闭 */
  it('点击外部应关闭浮层', async () => {
    const wrapper = mountSelect({ modelValue: 'a', options });
    await wrapper.find('.app-select__trigger').trigger('click');
    expect(findMenu()).not.toBeNull();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await wrapper.vm.$nextTick();
    expect(findMenu()).toBeNull();
  });

  /** 禁用状态下不可展开 */
  it('禁用时点击不应展开', async () => {
    const wrapper = mountSelect({ modelValue: 'a', options, disabled: true });
    await wrapper.find('.app-select__trigger').trigger('click');
    expect(findMenu()).toBeNull();
  });
});
