// @author ygw
// 搜索结果组件测试
import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import SearchResults from '../SearchResults.vue';
import type { SearchItem } from '@/types';

/** 测试用搜索数据 */
const mockResults: SearchItem[] = [
  {
    id: 'json-formatter',
    title: 'JSON Formatter',
    subtitle: 'JSON 格式化',
    icon: 'braces',
    item_type: 'plugin',
    keywords: ['json'],
    score: 100,
    plugin_id: 'json-formatter',
  },
  {
    id: 'calc-pad',
    title: '计算稿纸',
    subtitle: '多行计算',
    icon: 'calculator',
    item_type: 'plugin',
    keywords: ['calc'],
    score: 80,
    plugin_id: 'calc-pad',
  },
];

describe('SearchResults', () => {
  /** 测试渲染结果列表 */
  it('应正确渲染搜索结果列表', () => {
    const wrapper = mount(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 0,
      },
    });

    const items = wrapper.findAll('.result-item');
    expect(items).toHaveLength(2);
    expect(items[0].text()).toContain('JSON Formatter');
    expect(items[1].text()).toContain('计算稿纸');
  });

  /** 测试选中高亮 */
  it('选中项应有高亮样式', () => {
    const wrapper = mount(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 1,
      },
    });

    const items = wrapper.findAll('.result-item');
    expect(items[0].classes()).not.toContain('selected');
    expect(items[1].classes()).toContain('selected');
  });

  /** 测试空状态 */
  it('无结果时应显示空状态提示', () => {
    const wrapper = mount(SearchResults, {
      props: {
        results: [],
        selectedIndex: 0,
        emptyText: '未找到匹配项',
      },
    });

    expect(wrapper.find('.empty-state').exists()).toBe(true);
    expect(wrapper.text()).toContain('未找到匹配项');
  });

  /** 测试点击激活事件 — 同时触发 select 和 activate */
  it('点击条目应触发 select 和 activate 事件', async () => {
    const wrapper = mount(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 0,
      },
    });

    await wrapper.findAll('.result-item')[0].trigger('click');
    expect(wrapper.emitted('activate')).toBeTruthy();
    expect(wrapper.emitted('activate')![0]).toEqual([mockResults[0]]);
    expect(wrapper.emitted('select')).toBeTruthy();
    expect(wrapper.emitted('select')![0]).toEqual([0]);
  });

  /** 测试鼠标悬停不改变选中状态 */
  it('鼠标悬停不应触发 select 事件', async () => {
    const wrapper = mount(SearchResults, {
      props: {
        results: mockResults,
        selectedIndex: 0,
      },
    });

    await wrapper.findAll('.result-item')[1].trigger('mouseenter');
    expect(wrapper.emitted('select')).toBeFalsy();
  });

  /** 测试加载状态 */
  it('加载中应显示加载提示', () => {
    const wrapper = mount(SearchResults, {
      props: {
        results: [],
        selectedIndex: 0,
        isLoading: true,
      },
    });

    expect(wrapper.text()).toContain('搜索中');
  });
});
