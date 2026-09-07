import { createPinia, setActivePinia } from 'pinia';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePluginsStore } from '../plugins';

vi.mock('@/services/tauri', () => ({
  getPlugins: vi.fn(),
  enablePlugin: vi.fn(),
  disablePlugin: vi.fn(),
  uninstallPlugin: vi.fn(),
  reinstallPlugin: vi.fn(),
  installThirdPartyPlugin: vi.fn(),
}));

describe('usePluginsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it('初始状态应正确', () => {
    const store = usePluginsStore();

    expect(store.plugins).toEqual([]);
    expect(store.isLoading).toBe(false);
    expect(store.isLoaded).toBe(false);
    expect(store.error).toBeNull();
  });

  it('loadPlugins 应加载插件列表', async () => {
    const { getPlugins } = await import('@/services/tauri');
    const mockPlugins = [{ id: 'json-formatter', name: 'JSON', version: '1.0.0', enabled: true }];
    (getPlugins as ReturnType<typeof vi.fn>).mockResolvedValue(mockPlugins);

    const store = usePluginsStore();
    await store.loadPlugins();

    expect(getPlugins).toHaveBeenCalledTimes(1);
    expect(store.plugins).toEqual(mockPlugins);
    expect(store.isLoaded).toBe(true);
    expect(store.isLoading).toBe(false);
    expect(store.error).toBeNull();
  });

  it('已加载时 loadPlugins 默认不重复请求', async () => {
    const { getPlugins } = await import('@/services/tauri');
    (getPlugins as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const store = usePluginsStore();
    await store.loadPlugins();
    await store.loadPlugins();

    expect(getPlugins).toHaveBeenCalledTimes(1);
  });

  it('loadPlugins 失败时应设置 error', async () => {
    const { getPlugins } = await import('@/services/tauri');
    (getPlugins as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('network'));

    const store = usePluginsStore();
    await store.loadPlugins();

    expect(store.error).toBe('加载插件列表失败');
    expect(store.isLoading).toBe(false);
  });
});
