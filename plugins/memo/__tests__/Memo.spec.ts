import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
/* eslint-disable ts/no-explicit-any -- 测试文件中 mock 数据允许使用 any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import Memo from '../Memo.vue';

/** Mock fasty API */
vi.mock('@/services/fasty-api', () => ({
  createPluginDatabase: () => ({ put: vi.fn().mockResolvedValue(undefined) }),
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

describe('memo.vue - Typora 极简风格与持久化测试', () => {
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

  it('编辑区顶部操作栏不应存在置顶按钮（已精简移除）', async () => {
    const { wrapper } = mountMemo([{ id: '1', title: '笔记', content: '内容', pinned: false, updatedAt: Date.now() }]);
    await flushPromises();

    expect(wrapper.find('.editor-top-bar .pin-btn').exists()).toBe(false);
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

  it('底部状态栏展示保存状态指示器', async () => {
    const { wrapper } = mountMemo([{ id: '1', title: '测试', content: '内容', pinned: false, updatedAt: Date.now() }]);
    await flushPromises();

    const saveWrap = wrapper.find('.save-status-wrap');
    expect(saveWrap.exists()).toBe(true);
    expect(wrapper.find('.status-dot').exists()).toBe(true);
  });

  it('输入内容后标记未保存，3秒后自动保存并写入 localStorage 灾备', async () => {
    vi.useFakeTimers();
    const { wrapper } = mountMemo([
      { id: '1', title: '原标题', content: '原正文', pinned: false, updatedAt: Date.now() },
    ]);
    await flushPromises();

    const titleInput = wrapper.find<HTMLInputElement>('.doc-title-input');
    await titleInput.setValue('新修改标题');
    await titleInput.trigger('input');

    // 输入后处于未保存状态
    expect(wrapper.find('.status-dot.unsaved').exists()).toBe(true);

    // 快进 3000ms 触发 3 秒自动保存
    vi.advanceTimersByTime(3000);
    await flushPromises();

    // 自动保存完成，状态变为 saved
    expect(wrapper.find('.status-dot.saved').exists()).toBe(true);

    // 验证 localStorage 灾备中写入了最新数据
    const backup = localStorage.getItem('fasty-memo-notes-backup-v1');
    expect(backup).not.toBeNull();
    const parsed = JSON.parse(backup!);
    expect(parsed[0].title).toBe('新修改标题');

    vi.useRealTimers();
  });

  it('切换备忘录时强制提交保存当前笔记，杜绝数据覆写', async () => {
    const { wrapper, pluginData } = mountMemo([
      { id: '1', title: '笔记1', content: '内容1', pinned: false, updatedAt: 200 },
      { id: '2', title: '笔记2', content: '内容2', pinned: false, updatedAt: 100 },
    ]);
    await flushPromises();

    // 修改笔记 1 标题
    const titleInput = wrapper.find<HTMLInputElement>('.doc-title-input');
    await titleInput.setValue('笔记1-新标题');
    await titleInput.trigger('input');

    // 切换到笔记 2
    const items = wrapper.findAll('.note-item');
    expect(items.length).toBe(2);
    await items[1].trigger('click');
    await flushPromises();

    // 确认已切换到笔记 2
    expect(titleInput.element.value).toBe('笔记2');
    // 确认笔记 1 的修改已安全落盘到数据中，未被覆盖
    const note1 = pluginData.notes?.find((n: any) => n.id === '1');
    expect(note1.title).toBe('笔记1-新标题');
  });

  it('按快捷键 Cmd+S / Ctrl+S 立即触发保存', async () => {
    const { wrapper } = mountMemo([
      { id: '1', title: '测试', content: '快捷键测试', pinned: false, updatedAt: Date.now() },
    ]);
    await flushPromises();

    const titleInput = wrapper.find<HTMLInputElement>('.doc-title-input');
    await titleInput.setValue('按下Cmd+S保存');
    await titleInput.trigger('input');

    // 模拟按下 Cmd+S
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true }));
    await flushPromises();

    // 立即保存到 localStorage
    const backup = localStorage.getItem('fasty-memo-notes-backup-v1');
    expect(backup).toContain('按下Cmd+S保存');
    expect(wrapper.find('.status-dot.saved').exists()).toBe(true);
  });

  it('窗口失焦（blur）时立即触发保存', async () => {
    const { wrapper } = mountMemo([
      { id: '1', title: '测试', content: '失焦测试', pinned: false, updatedAt: Date.now() },
    ]);
    await flushPromises();

    const titleInput = wrapper.find<HTMLInputElement>('.doc-title-input');
    await titleInput.setValue('失焦内容');
    await titleInput.trigger('input');

    // 模拟 window blur
    window.dispatchEvent(new Event('blur'));
    await flushPromises();

    const backup = localStorage.getItem('fasty-memo-notes-backup-v1');
    expect(backup).toContain('失焦内容');
  });

  it('组件卸载前强制提交保存', async () => {
    const { wrapper } = mountMemo([
      { id: '1', title: '测试', content: '卸载测试', pinned: false, updatedAt: Date.now() },
    ]);
    await flushPromises();

    const titleInput = wrapper.find<HTMLInputElement>('.doc-title-input');
    await titleInput.setValue('卸载前保存的内容');
    await titleInput.trigger('input');

    wrapper.unmount();
    await flushPromises();

    const backup = localStorage.getItem('fasty-memo-notes-backup-v1');
    expect(backup).toContain('卸载前保存的内容');
  });

  it('当 pluginData 为空时能自动从 localStorage 灾备中恢复数据', async () => {
    // 预置 localStorage 灾备数据
    const backupNotes = [
      { id: 'backup-1', title: '灾备笔记', content: '防丢失恢复内容', pinned: false, updatedAt: Date.now() },
    ];
    localStorage.setItem('fasty-memo-notes-backup-v1', JSON.stringify(backupNotes));

    // 挂载空 pluginData
    const { wrapper } = mountMemo([]);
    await flushPromises();

    // 应该成功从灾备中恢复
    const items = wrapper.findAll('.note-item');
    expect(items.length).toBe(1);
    expect(items[0].text()).toContain('灾备笔记');
  });
});
