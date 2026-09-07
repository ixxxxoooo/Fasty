// @author ixxxxoooo
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { reactive } from 'vue';
import Memo from '../Memo.vue';
import { mountWithI18n } from '@/utils/testUtils';

/** Mock fasty API */
vi.mock('@/services/fasty-api', () => ({
  fasty: {
    tts: {
      speak: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

/** 辅助挂载 Memo 组件（与 PluginView 保持一致，注入 reactive 对象） */
function mountMemo(initialNotes?: any[]) {
  const pluginData = reactive<{ notes?: any[] }>({ notes: initialNotes });
  const wrapper = mountWithI18n(Memo, {
    global: {
      provide: {
        pluginData,
      },
    },
  });
  return { wrapper, pluginData };
}

describe('Memo.vue - Typora 极简风格与持久化测试', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('无备忘录时应显示空状态', () => {
    const { wrapper } = mountMemo([]);
    expect(wrapper.find('.empty-editor').exists()).toBe(true);
    expect(wrapper.find('.empty-list').exists()).toBe(true);
  });

  it('完全移除了富文本工具栏与源码切换工具栏', () => {
    const { wrapper } = mountMemo([
      { id: '1', title: '测试笔记', content: '测试内容', pinned: false, updatedAt: Date.now() },
    ]);
    expect(wrapper.find('.fmt-toolbar').exists()).toBe(false);
    expect(wrapper.find('.src-toolbar').exists()).toBe(false);
    expect(wrapper.find('.content-area').exists()).toBe(false);
  });

  it('侧边栏应支持点击折叠与展开', async () => {
    const { wrapper } = mountMemo([
      { id: '1', title: '测试笔记', content: '测试内容', pinned: false, updatedAt: Date.now() },
    ]);

    const sidebar = wrapper.find('aside.sidebar');
    expect(sidebar.classes()).not.toContain('collapsed');

    // 点击侧边栏内的折叠按钮
    const collapseBtn = wrapper.find('.sidebar-head .ghost-btn:last-child');
    await collapseBtn.trigger('click');
    expect(sidebar.classes()).toContain('collapsed');

    // 折叠后，编辑区顶部应出现展开按钮并可点击展开
    const expandBtn = wrapper.find('.editor-top-bar .expand-btn');
    expect(expandBtn.exists()).toBe(true);
    await expandBtn.trigger('click');
    expect(sidebar.classes()).not.toContain('collapsed');
  });

  it('添加备忘录后自动保存到 reactive 的 pluginData.notes 中', async () => {
    const { wrapper, pluginData } = mountMemo([]);
    const addBtn = wrapper.find('.sidebar-head .ghost-btn');
    await addBtn.trigger('click');
    await flushPromises();

    expect(wrapper.findAll('.note-item').length).toBe(1);
    expect(wrapper.find('.doc-title-input').exists()).toBe(true);
    // 关键验证：数据已正确自动写入 reactive 的 pluginData.notes
    expect(Array.isArray(pluginData.notes)).toBe(true);
    expect(pluginData.notes?.length).toBe(1);
  });

  it('标题应允许完全删空，绝不强制弹回覆盖', async () => {
    const { wrapper, pluginData } = mountMemo([
      { id: '1', title: '原标题', content: '第一行正文摘要\n第二行内容', pinned: false, updatedAt: Date.now() },
    ]);
    await flushPromises();

    const titleInput = wrapper.find<HTMLInputElement>('.doc-title-input');
    expect(titleInput.element.value).toBe('原标题');

    // 模拟用户全选并退格删空标题
    await titleInput.setValue('');
    await flushPromises();

    // 标题输入框应保持为空，不被弹回
    expect(titleInput.element.value).toBe('');
    // 列表项应智能展示从正文提取的摘要
    expect(wrapper.find('.note-title').text()).toBe('第一行正文摘要');
    // 持久化数据中的标题同步更新为空
    expect(pluginData.notes?.[0].title).toBe('');
  });

  it('支持切换置顶状态并自动同步存储', async () => {
    const { wrapper, pluginData } = mountMemo([
      { id: '1', title: '待置顶', content: '内容', pinned: false, updatedAt: Date.now() },
    ]);
    await flushPromises();

    const pinBtn = wrapper.find('.editor-top-bar .pin-btn');
    await pinBtn.trigger('click');
    await flushPromises();

    expect(wrapper.find('.pin-icon').exists()).toBe(true);
    expect(pluginData.notes?.[0].pinned).toBe(true);
  });

  it('搜索框能正确过滤笔记列表', async () => {
    const { wrapper } = mountMemo([
      { id: '1', title: '购物清单', content: '买牛奶', pinned: false, updatedAt: Date.now() },
      { id: '2', title: '会议纪要', content: '讨论规划', pinned: false, updatedAt: Date.now() },
    ]);

    const searchInput = wrapper.find('.search-input');
    await searchInput.setValue('购物');
    await flushPromises();

    const items = wrapper.findAll('.note-item');
    expect(items.length).toBe(1);
    expect(items[0].text()).toContain('购物清单');
  });

  it('正确展示底部字数统计', async () => {
    const { wrapper } = mountMemo([
      { id: '1', title: '测试', content: '你好 世界', pinned: false, updatedAt: Date.now() },
    ]);
    await flushPromises();

    const footerStat = wrapper.find('.footer-stat');
    expect(footerStat.exists()).toBe(true);
    expect(footerStat.text()).toContain('4');
  });
});
