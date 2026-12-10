/* eslint-disable ts/no-explicit-any -- 测试文件中 mock 数据允许使用 any */
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import ClipboardHistory from '../ClipboardHistory.vue';

const { mockGetHistory, mockGetFavorites, mockClipboardWrite, mockHideMainWindow, mockSimulatePaste } = vi.hoisted(
  () => ({
    mockGetHistory: vi.fn().mockResolvedValue([]),
    mockGetFavorites: vi.fn().mockResolvedValue([]),
    mockClipboardWrite: vi.fn().mockResolvedValue(true),
    mockHideMainWindow: vi.fn().mockResolvedValue(undefined),
    mockSimulatePaste: vi.fn().mockResolvedValue(undefined),
  }),
);

// ── Mock 宿主与插件 API ──
vi.mock('@/services/fasty-api', () => ({
  fasty: {
    setSubInput: vi.fn(async () => () => {}),
    setSubInputValue: vi.fn(),
    removeSubInput: vi.fn(),
    onWindowShown: vi.fn(async () => () => {}),
    onSettingChanged: vi.fn(async () => () => {}),
    settings: {
      get: vi.fn(async () => null),
      set: vi.fn(async () => {}),
    },
    hideMainWindow: (...args: unknown[]) => mockHideMainWindow(...args),
    simulatePaste: (...args: unknown[]) => mockSimulatePaste(...args),
    getAccessibilityStatus: vi.fn().mockResolvedValue({ trusted: true }),
    requestAccessibilityPermission: vi.fn().mockResolvedValue(undefined),
    convertFileSrc: (path: string) => path,
    clipboard: {
      getHistory: (...args: unknown[]) => mockGetHistory(...args),
      getFavorites: (...args: unknown[]) => mockGetFavorites(...args),
      search: vi.fn().mockResolvedValue([]),
      readImage: vi.fn(),
      write: (...args: unknown[]) => mockClipboardWrite(...args),
      onClipboardChange: vi.fn(async () => () => {}),
      remove: vi.fn(),
      clear: vi.fn(),
      toggleFavorite: vi.fn(),
      copyImageData: vi.fn(),
      writeImageFile: vi.fn(),
    },
  },
}));

vi.mock('@/composables/useKeyboard', () => ({
  useKeyboard: vi.fn(() => {}),
}));

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string) => k, locale: { value: 'zh-CN' } }),
}));

const entry = {
  id: 1,
  content: 'hello fasty',
  content_type: 'text',
  source_app: null,
  is_pinned: 0,
  is_favorited: 1,
  created_at: '2026-09-06T00:00:00Z',
};

function mountWith(options: { command?: string, pluginData?: Record<string, any> } = {}) {
  return mount(ClipboardHistory, {
    global: {
      provide: {
        pluginData: options.pluginData ?? ref<Record<string, any>>({}),
        initialCommand: ref<string>(options.command ?? ''),
      },
      mocks: { $t: (k: string) => k },
    },
  });
}

describe('clipboardHistory 收藏分类', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fasty.setSubInput as any).mockImplementation(async () => () => {});
    mockGetHistory.mockResolvedValue([]);
    mockGetFavorites.mockResolvedValue([]);
  });

  it('指令直达 favorites 时自动切到收藏分类并加载收藏', async () => {
    mockGetFavorites.mockResolvedValue([entry]);

    const wrapper = mountWith({ command: 'favorites' });
    await flushPromises();

    expect(mockGetFavorites).toHaveBeenCalledTimes(1);
    // 收藏 tab 处于激活态（分类顺序 all/text/image/favorites → 索引 3）
    const tabs = wrapper.findAll('.category-tab');
    expect(tabs[3].classes()).toContain('active');
    // 列表渲染出收藏条目
    expect(wrapper.text()).toContain('hello fasty');
    wrapper.unmount();
  });

  it('普通进入默认「全部」分类，不加载收藏', async () => {
    const wrapper = mountWith({ command: '' });
    await flushPromises();

    expect(mockGetHistory).toHaveBeenCalledTimes(1);
    expect(mockGetFavorites).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('点击收藏 tab 手动切换到收藏分类', async () => {
    mockGetFavorites.mockResolvedValue([entry]);

    const wrapper = mountWith({ command: '' });
    await flushPromises();
    expect(mockGetFavorites).not.toHaveBeenCalled();

    const tabs = wrapper.findAll('.category-tab');
    await tabs[3].trigger('click');
    await flushPromises();

    expect(mockGetFavorites).toHaveBeenCalledTimes(1);
    expect(tabs[3].classes()).toContain('active');
    expect(wrapper.text()).toContain('hello fasty');
    wrapper.unmount();
  });
});
describe('clipboardHistory 双击填充', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    (fasty.setSubInput as any).mockImplementation(async () => () => {});
    mockGetHistory.mockResolvedValue([entry]);
    mockGetFavorites.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('双击应取消单击复制并触发粘贴填充', async () => {
    mockClipboardWrite.mockResolvedValue(true);
    mockHideMainWindow.mockResolvedValue(undefined);
    mockSimulatePaste.mockResolvedValue(undefined);

    const wrapper = mountWith();
    await flushPromises();

    const item = wrapper.find('.clip-item');
    expect(item.exists()).toBe(true);

    // 模拟双击：先 click 再 dblclick（真实浏览器序列）
    await item.trigger('click');
    await item.trigger('dblclick');
    await flushPromises();

    // 单击延迟复制应被取消
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();

    expect(mockClipboardWrite).toHaveBeenCalledWith('hello fasty');
    expect(mockHideMainWindow).toHaveBeenCalled();
    expect(mockSimulatePaste).toHaveBeenCalledWith(250);
    // 不应因延迟单击再多写一次（总共仅 paste 路径那一次）
    expect(mockClipboardWrite).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  it('单击延迟后应只复制不粘贴', async () => {
    mockClipboardWrite.mockResolvedValue(true);

    const wrapper = mountWith();
    await flushPromises();

    const item = wrapper.find('.clip-item');
    await item.trigger('click');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();

    expect(mockClipboardWrite).toHaveBeenCalledWith('hello fasty');
    expect(mockHideMainWindow).not.toHaveBeenCalled();
    expect(mockSimulatePaste).not.toHaveBeenCalled();

    wrapper.unmount();
  });

  it('条目含有 source_app 时应正常渲染来源应用徽标', async () => {
    mockGetHistory.mockResolvedValue([{ ...entry, source_app: 'Google Chrome' }]);

    const wrapper = mountWith();
    await flushPromises();

    const sub = wrapper.find('.clip-sub');
    expect(sub.exists()).toBe(true);
    expect(sub.text()).toContain('Google Chrome');
    wrapper.unmount();
  });

  it('右侧预览面板展示选中条目的完整内容与操作按钮', async () => {
    mockGetHistory.mockResolvedValue([{ ...entry, content: '第一行\n第二行' }]);

    const wrapper = mountWith();
    await flushPromises();

    const preview = wrapper.find('.clip-prev-text');
    expect(preview.exists()).toBe(true);
    expect(preview.text()).toContain('第二行');
    expect(wrapper.findAll('.clip-prev-foot .pl-btn').length).toBeGreaterThanOrEqual(4);
    wrapper.unmount();
  });

  it('刚复制的条目（SQLite 或 ISO 格式）应正确显示为刚刚，无 8 小时偏差', async () => {
    // 模拟 SQLite UTC 时间字符串（与当前时间一致）
    const nowUtc = new Date().toISOString();
    mockGetHistory.mockResolvedValue([{ ...entry, created_at: nowUtc }]);

    const wrapper = mountWith();
    await flushPromises();

    const sub = wrapper.find('.clip-sub');
    expect(sub.exists()).toBe(true);
    expect(sub.text()).toContain('clipboard.justNow');
    wrapper.unmount();
  });
});

describe('clipboardHistory 唤醒与子输入框行为', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fasty.setSubInput as any).mockImplementation(async () => () => {});
    mockGetHistory.mockResolvedValue([entry]);
    mockGetFavorites.mockResolvedValue([]);
  });

  it('挂载时即使注入的 pluginData 包含 content，也不填入子输入框，子输入框保持为空', async () => {
    const pluginDataObj: Record<string, any> = { content: '复制的文字' };
    const wrapper = mountWith({ pluginData: pluginDataObj });
    await flushPromises();

    // 验证 fasty.setSubInputValue 没有被调用传入 '复制的文字'
    expect(fasty.setSubInputValue).not.toHaveBeenCalledWith('复制的文字');
    // 初始进入确保调用 setSubInputValue('') 清空子输入框
    expect(fasty.setSubInputValue).toHaveBeenCalledWith('');
    // pluginData.content 脏数据被清除
    expect(pluginDataObj.content).toBeUndefined();
    // 列表依然加载完整历史
    expect(mockGetHistory).toHaveBeenCalled();
    expect(wrapper.text()).toContain('hello fasty');
    wrapper.unmount();
  });
});
