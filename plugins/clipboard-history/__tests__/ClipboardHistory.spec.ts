/* eslint-disable ts/no-explicit-any -- 测试文件中 mock 数据允许使用 any */
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { getClipboardFavorites, getClipboardHistory } from '@/services/tauri';
import ClipboardHistory from '../ClipboardHistory.vue';

// ── Mock 宿主与插件 API ──
vi.mock('@/services/fasty-api', () => ({
  fasty: {
    setSubInput: vi.fn(async () => () => {}),
    setSubInputValue: vi.fn(),
    removeSubInput: vi.fn(),
    clipboard: {
      readImage: vi.fn(),
      onClipboardChange: vi.fn(async () => () => {}),
    },
  },
}));

vi.mock('@/services/tauri', () => ({
  getClipboardHistory: vi.fn(),
  getClipboardFavorites: vi.fn(),
  searchClipboard: vi.fn(),
  deleteClipboardEntry: vi.fn(),
  clearClipboardHistory: vi.fn(),
  toggleClipboardPin: vi.fn(),
  toggleClipboardFavorite: vi.fn(),
  writeToClipboard: vi.fn(),
  writeImageFileToClipboard: vi.fn(),
  hideWindow: vi.fn(),
  simulatePaste: vi.fn(),
  checkAccessibilityPermission: vi.fn().mockResolvedValue(true),
  requestAccessibilityPermission: vi.fn().mockResolvedValue(true),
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
  const pinia = createPinia();
  setActivePinia(pinia);
  return mount(ClipboardHistory, {
    global: {
      plugins: [pinia],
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
    (getClipboardHistory as any).mockResolvedValue([]);
    (getClipboardFavorites as any).mockResolvedValue([]);
  });

  it('指令直达 favorites 时自动切到收藏分类并加载收藏', async () => {
    (getClipboardFavorites as any).mockResolvedValue([entry]);

    const wrapper = mountWith({ command: 'favorites' });
    await flushPromises();

    expect(getClipboardFavorites).toHaveBeenCalledTimes(1);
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

    expect(getClipboardHistory).toHaveBeenCalledTimes(1);
    expect(getClipboardFavorites).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('点击收藏 tab 手动切换到收藏分类', async () => {
    (getClipboardFavorites as any).mockResolvedValue([entry]);

    const wrapper = mountWith({ command: '' });
    await flushPromises();
    expect(getClipboardFavorites).not.toHaveBeenCalled();

    const tabs = wrapper.findAll('.category-tab');
    await tabs[3].trigger('click');
    await flushPromises();

    expect(getClipboardFavorites).toHaveBeenCalledTimes(1);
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
    (getClipboardHistory as any).mockResolvedValue([entry]);
    (getClipboardFavorites as any).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('双击应取消单击复制并触发粘贴填充', async () => {
    const { writeToClipboard, hideWindow, simulatePaste } = await import('@/services/tauri');
    (writeToClipboard as any).mockResolvedValue(undefined);
    (hideWindow as any).mockResolvedValue(undefined);
    (simulatePaste as any).mockResolvedValue(undefined);

    const wrapper = mountWith();
    await flushPromises();

    const item = wrapper.find('.entry-item');
    expect(item.exists()).toBe(true);

    // 模拟双击：先 click 再 dblclick（真实浏览器序列）
    await item.trigger('click');
    await item.trigger('dblclick');
    await flushPromises();

    // 单击延迟复制应被取消
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();

    expect(writeToClipboard).toHaveBeenCalledWith('hello fasty');
    expect(hideWindow).toHaveBeenCalled();
    expect(simulatePaste).toHaveBeenCalledWith(250);
    // 不应因延迟单击再多写一次（总共仅 paste 路径那一次）
    expect(writeToClipboard).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  it('单击延迟后应只复制不粘贴', async () => {
    const { writeToClipboard, hideWindow, simulatePaste } = await import('@/services/tauri');
    (writeToClipboard as any).mockResolvedValue(undefined);

    const wrapper = mountWith();
    await flushPromises();

    const item = wrapper.find('.entry-item');
    await item.trigger('click');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();

    expect(writeToClipboard).toHaveBeenCalledWith('hello fasty');
    expect(hideWindow).not.toHaveBeenCalled();
    expect(simulatePaste).not.toHaveBeenCalled();

    wrapper.unmount();
  });

  it('条目含有 source_app 时应正常渲染来源应用徽标', async () => {
    (getClipboardHistory as any).mockResolvedValue([{ ...entry, source_app: 'Google Chrome' }]);

    const wrapper = mountWith();
    await flushPromises();

    const sourceBadge = wrapper.find('.entry-source');
    expect(sourceBadge.exists()).toBe(true);
    expect(sourceBadge.text()).toContain('Google Chrome');
    wrapper.unmount();
  });

  it('刚复制的条目（SQLite 或 ISO 格式）应正确显示为刚刚，无 8 小时偏差', async () => {
    // 模拟 SQLite UTC 时间字符串（与当前时间一致）
    const nowUtc = new Date().toISOString();
    (getClipboardHistory as any).mockResolvedValue([{ ...entry, created_at: nowUtc }]);

    const wrapper = mountWith();
    await flushPromises();

    const timeSpan = wrapper.find('.entry-time');
    expect(timeSpan.exists()).toBe(true);
    expect(timeSpan.text()).toBe('clipboard.justNow');
    wrapper.unmount();
  });
});

describe('clipboardHistory 唤醒与子输入框行为', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fasty.setSubInput as any).mockImplementation(async () => () => {});
    (getClipboardHistory as any).mockResolvedValue([entry]);
    (getClipboardFavorites as any).mockResolvedValue([]);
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
    expect(getClipboardHistory).toHaveBeenCalled();
    expect(wrapper.text()).toContain('hello fasty');
    wrapper.unmount();
  });
});
