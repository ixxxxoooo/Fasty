// @author ixxxxoooo
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => vi.fn()),
}));

vi.mock('@/services/tauri', () => ({
  getClipboardHistory: vi.fn(),
}));

vi.mock('@/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe('useLauncherAutoPasteClear', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('隐藏后定时清空，再次显示取消清空', async () => {
    const { useSearchStore } = await import('@/stores/search');
    const { useSettingsStore } = await import('@/stores/settings');
    const { useLauncherAutoPasteClear } = await import('../useLauncherAutoPasteClear');

    const searchStore = useSearchStore();
    const settingsStore = useSettingsStore();
    settingsStore.autoClearSearch = '1000';
    searchStore.query = 'keep-me';

    const clearLauncherState = vi.fn(() => {
      searchStore.clearSearch();
    });
    const focusSearchInput = vi.fn();
    const eventUnlisteners: (() => void)[] = [];

    const { scheduleAutoClear, cancelAutoClear } = useLauncherAutoPasteClear({
      route: { path: '/' } as never,
      focusSearchInput,
      clearLauncherState,
      eventUnlisteners,
    });

    scheduleAutoClear();
    expect(clearLauncherState).not.toHaveBeenCalled();

    cancelAutoClear();
    await vi.advanceTimersByTimeAsync(1500);
    expect(clearLauncherState).not.toHaveBeenCalled();
    expect(searchStore.query).toBe('keep-me');

    scheduleAutoClear();
    await vi.advanceTimersByTimeAsync(1000);
    expect(clearLauncherState).toHaveBeenCalledTimes(1);
    expect(searchStore.query).toBe('');
  });

  it('立即清空在 delay=0 时同步执行', async () => {
    const { useSettingsStore } = await import('@/stores/settings');
    const { useLauncherAutoPasteClear } = await import('../useLauncherAutoPasteClear');

    const settingsStore = useSettingsStore();
    settingsStore.autoClearSearch = '0';
    const clearLauncherState = vi.fn();

    const { scheduleAutoClear } = useLauncherAutoPasteClear({
      route: { path: '/' } as never,
      focusSearchInput: vi.fn(),
      clearLauncherState,
      eventUnlisteners: [],
    });

    scheduleAutoClear();
    expect(clearLauncherState).toHaveBeenCalledTimes(1);
  });

  it('窗口内剪贴板文本自动写入搜索框', async () => {
    const { getClipboardHistory } = await import('@/services/tauri');
    const { useSearchStore } = await import('@/stores/search');
    const { useSettingsStore } = await import('@/stores/settings');
    const { useLauncherAutoPasteClear } = await import('../useLauncherAutoPasteClear');

    const now = Date.now();
    vi.mocked(getClipboardHistory).mockResolvedValue([
      {
        id: 1,
        content: 'pasted-query',
        content_type: 'text',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: new Date(now - 1000).toISOString(),
      },
    ]);

    const searchStore = useSearchStore();
    const settingsStore = useSettingsStore();
    settingsStore.autoPasteSearch = '5000';
    const focusSearchInput = vi.fn();

    const { tryAutoPaste } = useLauncherAutoPasteClear({
      route: { path: '/' } as never,
      focusSearchInput,
      clearLauncherState: vi.fn(),
      eventUnlisteners: [],
    });

    await tryAutoPaste();
    expect(searchStore.query).toBe('pasted-query');
    expect(focusSearchInput).toHaveBeenCalledWith(true);
  });

  it('超时或不在 Launcher 路由时不粘贴', async () => {
    const { getClipboardHistory } = await import('@/services/tauri');
    const { useSearchStore } = await import('@/stores/search');
    const { useSettingsStore } = await import('@/stores/settings');
    const { useLauncherAutoPasteClear } = await import('../useLauncherAutoPasteClear');

    const now = Date.now();
    vi.mocked(getClipboardHistory).mockResolvedValue([
      {
        id: 1,
        content: 'stale',
        content_type: 'text',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: new Date(now - 10_000).toISOString(),
      },
    ]);

    const searchStore = useSearchStore();
    const settingsStore = useSettingsStore();
    settingsStore.autoPasteSearch = '5000';

    const api = useLauncherAutoPasteClear({
      route: { path: '/' } as never,
      focusSearchInput: vi.fn(),
      clearLauncherState: vi.fn(),
      eventUnlisteners: [],
    });

    await api.tryAutoPaste();
    expect(searchStore.query).toBe('');

    settingsStore.autoPasteSearch = 'off';
    vi.mocked(getClipboardHistory).mockResolvedValue([
      {
        id: 2,
        content: 'fresh',
        content_type: 'text',
        source_app: null,
        is_pinned: false,
        is_favorited: false,
        created_at: new Date(now - 100).toISOString(),
      },
    ]);
    await api.tryAutoPaste();
    expect(searchStore.query).toBe('');
    expect(getClipboardHistory).toHaveBeenCalledTimes(1);
  });
});
