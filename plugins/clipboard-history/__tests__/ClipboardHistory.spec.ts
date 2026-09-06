import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { ref } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import ClipboardHistory from '../ClipboardHistory.vue';
import { getClipboardFavorites, getClipboardHistory } from '@/services/tauri';
import { fasty } from '@/services/fasty-api';

// ── Mock 宿主与插件 API ──
vi.mock('@/services/fasty-api', () => ({
  fasty: {
    setSubInput: vi.fn(async () => () => {}),
    setSubInputValue: vi.fn(),
    removeSubInput: vi.fn(),
    clipboard: { readImage: vi.fn() },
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
}));

vi.mock('@/composables/useKeyboard', () => ({
  useKeyboard: vi.fn(() => {}),
}));

vi.mock('vue-i18n', () => {
  const { ref } = require('vue');
  return {
    useI18n: () => ({ t: (k: string) => k, locale: ref('zh-CN') }),
  };
});

const entry = {
  id: 1,
  content: 'hello fasty',
  content_type: 'text',
  source_app: null,
  is_pinned: 0,
  is_favorited: 1,
  created_at: '2026-09-06T00:00:00Z',
};

function mountWith(options: { command?: string } = {}) {
  const pinia = createPinia();
  setActivePinia(pinia);
  return mount(ClipboardHistory, {
    global: {
      plugins: [pinia],
      provide: {
        pluginData: ref<Record<string, any>>({}),
        initialCommand: ref<string>(options.command ?? ''),
      },
      mocks: { $t: (k: string) => k },
    },
  });
}

describe('ClipboardHistory 收藏分类', () => {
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