// @author ixxxxoooo
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import PluginIcon from '../PluginIcon.vue';

describe('pluginIcon.vue', () => {
  it('按尺寸与插件分类色相输出 CSS 变量', () => {
    const wrapper = mount(PluginIcon, { props: { icon: 'braces', pluginId: 'json-formatter', size: 40 } });
    const style = wrapper.attributes('style') ?? '';
    expect(style).toContain('--picon-size: 40px');
    expect(style).toContain('--picon-h: 245');
    expect(wrapper.find('svg').exists()).toBe(true);
  });

  it('variant 强制指定风格；onAccent 追加选中态 class', () => {
    const wrapper = mount(PluginIcon, { props: { icon: 'braces', variant: 'vivid', onAccent: true } });
    expect(wrapper.attributes('data-ist')).toBe('vivid');
    expect(wrapper.classes()).toContain('is-on-accent');
  });

  it('未知图标名回退到默认图标而不抛错', () => {
    const wrapper = mount(PluginIcon, { props: { icon: 'not-exists' } });
    expect(wrapper.find('svg').exists()).toBe(true);
  });
});
