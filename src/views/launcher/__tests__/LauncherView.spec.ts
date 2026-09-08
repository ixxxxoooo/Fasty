import { flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import LauncherView from '../LauncherView.vue';

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useRoute: () => ({ path: '/' }),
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

  it('当焦点在空白或列表处时，按键盘字符应自动聚焦并将字符录入搜索框（Type-to-Search）', async () => {
    const wrapper = mountWithI18n(LauncherView);
    await flushPromises();

    const input = wrapper.find('input').element as HTMLInputElement;
    // 模拟将焦点移到外部 document.body
    document.body.focus();

    // 模拟按下普通英文字符 'a'
    const eventA = new KeyboardEvent('keydown', {
      key: 'a',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(eventA);
    await flushPromises();

    expect(input.value).toBe('a');

    // 模拟按下普通英文字符 'b'
    const eventB = new KeyboardEvent('keydown', {
      key: 'b',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(eventB);
    await flushPromises();

    expect(input.value).toBe('ab');

    // 模拟按下 Backspace 退格键
    const eventBack = new KeyboardEvent('keydown', {
      key: 'Backspace',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(eventBack);
    await flushPromises();

    expect(input.value).toBe('a');

    // 模拟按下系统组合键 Cmd+C（不应作为打字字符录入）
    const eventCmdC = new KeyboardEvent('keydown', {
      key: 'c',
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(eventCmdC);
    await flushPromises();

    expect(input.value).toBe('a');

    wrapper.unmount();
  });
});
