import { invoke } from '@tauri-apps/api/core';
import { emitTo, listen } from '@tauri-apps/api/event';
import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
/* eslint-disable ts/no-explicit-any -- 测试文件中 mock 数据允许使用 any */
// 超级面板携带规则回归测试：
// 规则 = 「有选中文本时，常用工具宫格 / 最近使用进入插件必须携带 text + initialContent；无选中文本则不携带」
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import SuperPanelView from '../SuperPanelView.vue';

vi.mock('@/services/tauri', () => ({
  pasteAndReplaceText: vi.fn().mockResolvedValue(undefined),
  getClipboardHistory: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/stores/plugins', () => ({
  usePluginsStore: () => ({
    plugins: [],
    isLoading: false,
    isLoaded: false,
    error: null,
    loadPlugins: vi.fn(),
  }),
}));

/** 从 listen mock 中取出 super-panel-show-v2 的处理回调 */
function findShowHandler(): ((payload: { payload: any }) => void) | null {
  const call = (listen as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
    (c: unknown[]) => c[0] === 'super-panel-show-v2',
  );
  return call ? (call[1] as (payload: { payload: any }) => void) : null;
}

/** 最近一次发射到 launcher 的 super-panel-navigate 载荷 */
function lastNavigatePayload(): { pluginId: string, query: Record<string, string> } | null {
  const calls = (emitTo as unknown as ReturnType<typeof vi.fn>).mock.calls;
  for (let i = calls.length - 1; i >= 0; i -= 1) {
    const c = calls[i];
    if (c[0] === 'launcher' && c[1] === 'super-panel-navigate') {
      return c[2] as { pluginId: string, query: Record<string, string> };
    }
  }
  return null;
}

async function mountPanel() {
  const wrapper = mountWithI18n(SuperPanelView);
  await flushPromises();
  return wrapper;
}

/** 模拟超级面板被唤起并携带指定选中文本 */
async function triggerSelection(selectedText: string, recents: unknown[] = []) {
  (invoke as unknown as ReturnType<typeof vi.fn>).mockImplementation(async (cmd: string) => {
    if (cmd === 'get_recent_usage')
      return recents;
    return undefined;
  });
  const handler = findShowHandler();
  expect(handler).toBeTruthy();
  handler!({ payload: { selectedText, windowInfo: null, matches: [], previews: [] } });
  await flushPromises();
}

describe('superPanelView 携带规则（有选中文本必须携带）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('常用工具宫格：有选中文本时进入插件必须携带 text + initialContent', async () => {
    const wrapper = await mountPanel();
    await triggerSelection('1234567890');

    // 有上下文时默认在 context 标签，切到 dock 才能看到常用工具宫格
    const tabBtns = wrapper.findAll('.sp-tab-btn');
    expect(tabBtns.length).toBeGreaterThanOrEqual(2);
    await tabBtns[1].trigger('click');

    const toolCard = wrapper.find('.sp-tool-card');
    expect(toolCard.exists()).toBe(true);
    await toolCard.trigger('click');
    await flushPromises();

    const nav = lastNavigatePayload();
    expect(nav).not.toBeNull();
    expect(nav!.query.text).toBe('1234567890');
    expect(nav!.query.initialContent).toBe('1234567890');
  });

  it('常用工具宫格：无选中文本时不携带 text', async () => {
    const wrapper = await mountPanel();
    await triggerSelection('');

    const toolCard = wrapper.find('.sp-tool-card');
    expect(toolCard.exists()).toBe(true);
    await toolCard.trigger('click');
    await flushPromises();

    const nav = lastNavigatePayload();
    expect(nav).not.toBeNull();
    expect(nav!.query.text).toBeUndefined();
    expect(nav!.query.initialContent).toBeUndefined();
  });

  it('最近使用：有选中文本时进入插件必须携带 text + initialContent', async () => {
    const recents = [
      {
        id: 'plugin:timestamp-converter',
        plugin_id: 'timestamp-converter',
        title: '时间戳转换',
        item_type: 'plugin',
      },
    ];
    const wrapper = await mountPanel();
    await triggerSelection('1234567890', recents);

    const tabBtns = wrapper.findAll('.sp-tab-btn');
    await tabBtns[1].trigger('click');

    const recentRow = wrapper.find('.sp-recent-row');
    expect(recentRow.exists()).toBe(true);
    await recentRow.trigger('click');
    await flushPromises();

    const nav = lastNavigatePayload();
    expect(nav).not.toBeNull();
    expect(nav!.pluginId).toBe('timestamp-converter');
    expect(nav!.query.text).toBe('1234567890');
    expect(nav!.query.initialContent).toBe('1234567890');
  });

  it('常用工具宫格：点击剪贴板历史即使有选中文本也绝不携带 text 与 initialContent', async () => {
    const wrapper = await mountPanel();
    await triggerSelection('1234567890');

    const tabBtns = wrapper.findAll('.sp-tab-btn');
    await tabBtns[1].trigger('click');

    const toolCards = wrapper.findAll('.sp-tool-card');
    expect(toolCards.length).toBeGreaterThanOrEqual(2);
    await toolCards[1].trigger('click');
    await flushPromises();

    const nav = lastNavigatePayload();
    expect(nav).not.toBeNull();
    expect(nav!.pluginId).toBe('clipboard-history');
    expect(nav!.query.text).toBeUndefined();
    expect(nav!.query.initialContent).toBeUndefined();
  });

  it('最近使用：进入剪贴板历史即使有选中文本也不携带 text 与 initialContent', async () => {
    const recents = [
      {
        id: 'plugin:clipboard-history',
        plugin_id: 'clipboard-history',
        title: '剪贴板历史',
        item_type: 'plugin',
      },
    ];
    const wrapper = await mountPanel();
    await triggerSelection('1234567890', recents);

    const tabBtns = wrapper.findAll('.sp-tab-btn');
    await tabBtns[1].trigger('click');

    const recentRow = wrapper.find('.sp-recent-row');
    expect(recentRow.exists()).toBe(true);
    await recentRow.trigger('click');
    await flushPromises();

    const nav = lastNavigatePayload();
    expect(nav).not.toBeNull();
    expect(nav!.pluginId).toBe('clipboard-history');
    expect(nav!.query.text).toBeUndefined();
    expect(nav!.query.initialContent).toBeUndefined();
  });
});
