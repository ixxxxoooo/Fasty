// @author ixxxxoooo
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import ClipboardPreviewPane from '../components/ClipboardPreviewPane.vue';

vi.mock('@/services/fasty-api', () => ({ fasty: { convertFileSrc: (p: string) => p } }));

Element.prototype.scrollIntoView = vi.fn();

function entryOf(content: string) {
  return {
    id: 1,
    content,
    content_type: 'text',
    source_app: null,
    is_pinned: 0,
    is_favorited: 0,
    created_at: '2026-09-06T00:00:00Z',
  } as never;
}

function mountPane(content: string, query = '') {
  return mount(ClipboardPreviewPane, {
    props: { entry: entryOf(content), copied: false, query },
    global: {
      mocks: { $t: (k: string) => k },
      stubs: { CodeEditor: { template: '<div class="stub-code-editor" />' } },
    },
  });
}

describe('剪贴板预览高亮', () => {
  it('搜索时按关键字用 <mark> 高亮（不区分大小写）', () => {
    const wrapper = mountPane('Hello Fasty and fasty', 'fasty');
    const marks = wrapper.findAll('mark.pl-mark');
    expect(marks.map(m => m.text())).toEqual(['Fasty', 'fasty']);
    expect(wrapper.find('.clip-prev-text').text()).toBe('Hello Fasty and fasty');
  });

  it('用户内容中的 HTML 不会被当作标签渲染', () => {
    const wrapper = mountPane('<img src=x onerror=alert(1)> fasty', 'fasty');
    expect(wrapper.find('.clip-prev-text img').exists()).toBe(false);
    expect(wrapper.find('.clip-prev-text').text()).toContain('<img src=x onerror=alert(1)>');
  });

  it('识别为代码且无搜索词时使用语法高亮编辑器并显示语言标签', async () => {
    const wrapper = mountPane('{"a": 1, "b": [1, 2]}');
    await new Promise(r => setTimeout(r, 0));
    expect(wrapper.find('.clip-prev-lang').text()).toBe('JSON');
    expect(wrapper.find('.clip-prev-text').exists()).toBe(false);
  });

  it('代码有搜索词时回到带关键字高亮的原文', () => {
    const wrapper = mountPane('{"name": "fasty"}', 'fasty');
    expect(wrapper.findAll('mark.pl-mark')).toHaveLength(1);
    expect(wrapper.find('.clip-prev-text').classes()).toContain('mono');
  });

  it('普通文本无搜索词时不产生高亮', () => {
    const wrapper = mountPane('今天开会');
    expect(wrapper.find('mark').exists()).toBe(false);
    expect(wrapper.find('.clip-prev-lang').exists()).toBe(false);
  });
});
