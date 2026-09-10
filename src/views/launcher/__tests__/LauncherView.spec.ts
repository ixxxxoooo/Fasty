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

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => vi.fn()),
  emit: vi.fn(),
  emitTo: vi.fn(),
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
  getClipboardHistory: vi.fn().mockResolvedValue([]),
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

  it('复制 JSON 后重显窗口，自动填入原文并在列表显示格式化入口', async () => {
    const { listen } = await import('@tauri-apps/api/event');
    const { getClipboardHistory, matchContentAll } = await import('@/services/tauri');
    const { useSettingsStore } = await import('@/stores/settings');
    const { useSearchStore } = await import('@/stores/search');
    useSettingsStore().autoPasteSearch = '5000';
    const text = '{\n  "name": "Fasty"\n}';
    vi.mocked(getClipboardHistory).mockResolvedValueOnce([
      {
        id: 1,
        content: text,
        content_type: 'text',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: new Date().toISOString(),
      },
    ]);
    vi.mocked(matchContentAll).mockResolvedValueOnce([
      {
        plugin_id: 'json-formatter',
        feature_code: 'format',
        match_type: 'regex',
        label: '格式化 JSON',
        plugin_name: 'JSON 格式化',
        plugin_icon: 'braces',
      },
    ]);
    const wrapper = mountWithI18n(LauncherView);
    await flushPromises();
    vi.useFakeTimers();
    try {
      for (const [name, callback] of vi.mocked(listen).mock.calls) {
        if (name === 'fasty:window-shown')
          callback({ event: name, id: 1, payload: null });
      }
      await flushPromises();
      await vi.advanceTimersByTimeAsync(200);
      expect(useSearchStore().query).toBe(text);
      expect(wrapper.find('.search-results').text()).toContain('格式化 JSON');
      expect(useSearchStore().results[0].content_match?.text).toBe(text);
    }
    finally {
      wrapper.unmount();
      vi.useRealTimers();
    }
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

  it('从插件返回（重新激活 KeepAlive）时应清空搜索框及状态', async () => {
    const { useSearchStore } = await import('@/stores/search');
    const searchStore = useSearchStore();
    const TestApp = {
      components: { LauncherView },
      props: ['activeView'],
      template: `
        <KeepAlive>
          <LauncherView v-if="activeView === 'launcher'" />
          <div v-else class="mock-plugin">Plugin</div>
        </KeepAlive>
      `,
    };

    const wrapper = mountWithI18n(TestApp, {
      props: { activeView: 'launcher' },
    });
    await flushPromises();

    // 用户在搜索框中输入文字
    searchStore.query = 'test query';
    await flushPromises();
    const input = wrapper.find('input').element as HTMLInputElement;
    expect(input.value).toBe('test query');

    // 跳转到插件（LauncherView 被 deactivate）
    await wrapper.setProps({ activeView: 'plugin' });
    await flushPromises();
    expect(wrapper.find('.mock-plugin').exists()).toBe(true);

    // 从插件返回到主窗口（LauncherView 触发 onActivated）
    await wrapper.setProps({ activeView: 'launcher' });
    await flushPromises();

    // 搜索框及 store 状态应已清空
    expect(searchStore.query).toBe('');
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('');

    wrapper.unmount();
  });

  it('窗口重显（fasty:window-shown）时在 Launcher 根路径应重新拉取默认插件列表', async () => {
    const { listen } = await import('@tauri-apps/api/event');
    const { getDefaultPluginItems } = await import('@/services/tauri');
    const { useSearchStore } = await import('@/stores/search');
    const searchStore = useSearchStore();

    const wrapper = mountWithI18n(LauncherView);
    await flushPromises();

    const shownCall = (listen as unknown as ReturnType<typeof vi.fn>).mock.calls.find(
      (c: unknown[]) => c[0] === 'fasty:window-shown',
    );
    expect(shownCall).toBeTruthy();
    const shownCallback = shownCall![1] as () => void;

    // 无搜索词（默认列表态）时重显，应触发一次重新拉取
    searchStore.query = '';
    const callsBefore = vi.mocked(getDefaultPluginItems).mock.calls.length;
    shownCallback();
    await flushPromises();
    expect(vi.mocked(getDefaultPluginItems).mock.calls.length).toBeGreaterThan(callsBefore);

    wrapper.unmount();
  });
});
