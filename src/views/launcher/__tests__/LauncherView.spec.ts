import { flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import LauncherView from '../LauncherView.vue';

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/composables/useKeyboard', () => ({
  useKeyboard: vi.fn(),
  formatShortcut: (s: string) => s,
}));

vi.mock('@/services/tauri', () => ({
  hideWindow: vi.fn().mockResolvedValue(undefined),
  matchFiles: vi.fn().mockResolvedValue([]),
  matchImage: vi.fn().mockResolvedValue([]),
  matchContentAll: vi.fn().mockResolvedValue([]),
  openApp: vi.fn().mockResolvedValue(undefined),
  searchFiles: vi.fn().mockResolvedValue([]),
  getDefaultPluginItems: vi.fn().mockResolvedValue([]),
  searchItems: vi.fn().mockResolvedValue([]),
  getRecentUsage: vi.fn().mockResolvedValue([]),
  getAllSettings: vi.fn().mockResolvedValue({}),
  getPlugins: vi.fn().mockResolvedValue([]),
  setSetting: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {},
}));

describe('launcherView.vue', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it('组件能正常挂载', async () => {
    const wrapper = mountWithI18n(LauncherView);
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });

  it('应渲染搜索输入框与结果列表', async () => {
    const wrapper = mountWithI18n(LauncherView);
    await flushPromises();

    expect(wrapper.find('input').exists()).toBe(true);
    expect(wrapper.find('.search-results').exists()).toBe(true);
    wrapper.unmount();
  });
});
