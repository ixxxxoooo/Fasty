import type { MenuItem } from '../PluginContextMenu.vue';
import { mount } from '@vue/test-utils';
// @author ixxxxoooo
// ! 插件上下文菜单与级联子菜单测试
import { describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import PluginContextMenu from '../PluginContextMenu.vue';

const mockItems: MenuItem[] = [
  { id: 'item-1', label: '菜单项 1' },
  {
    id: 'parent-item',
    label: '具有子菜单的项',
    children: [
      { id: 'sub-1', label: '子项 1', checked: true },
      { id: 'sub-2', label: '子项 2', checked: false },
    ],
  },
];

describe('pluginContextMenu', () => {
  it('当 visible 为 false 时不应渲染浮层内容', () => {
    const wrapper = mount(PluginContextMenu, {
      props: {
        visible: false,
        items: mockItems,
        anchorEl: null,
      },
    });
    expect(document.body.querySelector('.plugin-ctx-menu')).toBeNull();
    wrapper.unmount();
  });

  it('当 visible 为 true 时正确渲染到 body', async () => {
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);

    const wrapper = mount(PluginContextMenu, {
      props: {
        visible: true,
        items: mockItems,
        anchorEl: anchor,
      },
    });
    await nextTick();

    const menu = document.body.querySelector('.plugin-ctx-menu');
    expect(menu).not.toBeNull();
    expect(menu?.textContent).toContain('菜单项 1');
    expect(menu?.textContent).toContain('具有子菜单的项');

    wrapper.unmount();
    anchor.remove();
  });

  it('点击普通菜单项应触发 select 与 close 事件', async () => {
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);

    const wrapper = mount(PluginContextMenu, {
      props: {
        visible: true,
        items: mockItems,
        anchorEl: anchor,
      },
    });
    await nextTick();

    const itemBtn = document.body.querySelector('.plugin-ctx-menu__item') as HTMLButtonElement;
    expect(itemBtn).not.toBeNull();
    await itemBtn.click();

    expect(wrapper.emitted('select')?.[0]).toEqual(['item-1']);
    expect(wrapper.emitted('close')).toBeTruthy();

    wrapper.unmount();
    anchor.remove();
  });

  it('鼠标悬停具有子菜单的项应展开子菜单且无脱节', async () => {
    vi.useFakeTimers();
    const anchor = document.createElement('button');
    anchor.getBoundingClientRect = () => ({
      top: 20,
      bottom: 48,
      left: 700,
      right: 728,
      width: 28,
      height: 28,
      x: 700,
      y: 20,
      toJSON: () => {},
    });
    document.body.appendChild(anchor);

    const wrapper = mount(PluginContextMenu, {
      props: {
        visible: true,
        items: mockItems,
        anchorEl: anchor,
      },
    });
    await nextTick();

    const items = document.body.querySelectorAll('.plugin-ctx-menu__item');
    const parentBtn = items[1] as HTMLButtonElement;
    expect(parentBtn).not.toBeNull();

    // 触发 mouseenter
    await parentBtn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    vi.advanceTimersByTime(100);
    await nextTick();

    const subMenu = document.body.querySelector('.plugin-ctx-menu--sub');
    expect(subMenu).not.toBeNull();
    expect(subMenu?.textContent).toContain('子项 1');
    expect(subMenu?.textContent).toContain('子项 2');

    // 验证类名包含了方向指示
    expect(
      subMenu?.classList.contains('plugin-ctx-menu--left') || subMenu?.classList.contains('plugin-ctx-menu--right'),
    ).toBe(true);

    wrapper.unmount();
    anchor.remove();
    vi.useRealTimers();
  });
});
