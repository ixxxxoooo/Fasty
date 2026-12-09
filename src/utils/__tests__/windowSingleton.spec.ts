import { getAllWebviewWindows, WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { createPinia, setActivePinia } from 'pinia';
// @author ixxxxoooo
/* eslint-disable ts/no-explicit-any -- 测试文件中 mock 数据允许使用 any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePluginsStore } from '@/stores/plugins';
import { openPluginPage } from '../openPlugin';
import { findExistingPluginWindow, focusPluginWindowIfOpen, isPluginSingleton } from '../windowSingleton';

describe('windowSingleton.ts & openPlugin.ts', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  describe('isPluginSingleton', () => {
    it('股票盯盘 stock-ticker 默认强制为单例', () => {
      expect(isPluginSingleton('stock-ticker')).toBe(true);
    });

    it('无配置的普通插件不为单例', () => {
      expect(isPluginSingleton('some-other-plugin')).toBe(false);
    });

    it('声明了 detach.singleton 为 true 的插件为单例', () => {
      const store = usePluginsStore();
      store.plugins = [
        {
          id: 'custom-tool',
          name: '自定义小工具',
          main: 'index.html',
          version: '1.0.0',
          category: 'utility',
          features: [],
          pluginSetting: {
            detach: {
              singleton: true,
            },
          },
        } as any,
      ];
      expect(isPluginSingleton('custom-tool')).toBe(true);
    });

    it('声明了 single: true 的插件为单例', () => {
      const store = usePluginsStore();
      store.plugins = [
        {
          id: 'pet',
          name: '桌宠',
          main: 'index.html',
          version: '1.0.0',
          category: 'utility',
          features: [],
          pluginSetting: {
            single: true,
          },
        } as any,
      ];
      expect(isPluginSingleton('pet')).toBe(true);
    });
  });

  describe('findExistingPluginWindow & focusPluginWindowIfOpen', () => {
    it('若无打开的窗口，返回 null', async () => {
      vi.mocked(WebviewWindow.getByLabel).mockResolvedValue(null);
      vi.mocked(getAllWebviewWindows).mockResolvedValue([]);

      const found = await findExistingPluginWindow('stock-ticker');
      expect(found).toBe(null);

      const focused = await focusPluginWindowIfOpen('stock-ticker');
      expect(focused).toBe(false);
    });

    it('根据固定 label plugin-window-stock-ticker 点查到已有窗口并唤醒聚焦', async () => {
      const mockWin = {
        label: 'plugin-window-stock-ticker',
        unminimize: vi.fn().mockResolvedValue(undefined),
        show: vi.fn().mockResolvedValue(undefined),
        setFocus: vi.fn().mockResolvedValue(undefined),
      };
      vi.mocked(WebviewWindow.getByLabel).mockResolvedValue(mockWin as any);

      const found = await findExistingPluginWindow('stock-ticker');
      expect(found).toBe(mockWin);

      const focused = await focusPluginWindowIfOpen('stock-ticker');
      expect(focused).toBe(true);
      expect(mockWin.unminimize).toHaveBeenCalled();
      expect(mockWin.show).toHaveBeenCalled();
      expect(mockWin.setFocus).toHaveBeenCalled();
    });

    it('若窗口为历史带时间戳的 label（如 plugin-stock-ticker-12345），也能通过列表匹配并激活', async () => {
      vi.mocked(WebviewWindow.getByLabel).mockResolvedValue(null);
      const mockWin = {
        label: 'plugin-stock-ticker-1788932000000',
        unminimize: vi.fn().mockResolvedValue(undefined),
        show: vi.fn().mockResolvedValue(undefined),
        setFocus: vi.fn().mockResolvedValue(undefined),
      };
      vi.mocked(getAllWebviewWindows).mockResolvedValue([mockWin as any]);

      const found = await findExistingPluginWindow('stock-ticker');
      expect(found).toBe(mockWin);

      const focused = await focusPluginWindowIfOpen('stock-ticker');
      expect(focused).toBe(true);
      expect(mockWin.setFocus).toHaveBeenCalled();
    });
  });

  describe('openPluginPage 行为', () => {
    it('若单例窗口已存在且非 manage=1，直接聚焦已有窗口并隐藏主窗，不触发路由跳转', async () => {
      const mockWin = {
        label: 'plugin-window-stock-ticker',
        unminimize: vi.fn().mockResolvedValue(undefined),
        show: vi.fn().mockResolvedValue(undefined),
        setFocus: vi.fn().mockResolvedValue(undefined),
      };
      vi.mocked(WebviewWindow.getByLabel).mockResolvedValue(mockWin as any);

      const mockRouter = {
        push: vi.fn().mockResolvedValue(undefined),
      };

      await openPluginPage(mockRouter as any, 'stock-ticker', {});
      expect(mockWin.setFocus).toHaveBeenCalled();
      expect(mockRouter.push).not.toHaveBeenCalled();
    });

    it('若传入 manage=1，即便单例窗口存在也允许在主窗口内打开管理界面', async () => {
      const mockWin = {
        label: 'plugin-window-stock-ticker',
        unminimize: vi.fn().mockResolvedValue(undefined),
        show: vi.fn().mockResolvedValue(undefined),
        setFocus: vi.fn().mockResolvedValue(undefined),
      };
      vi.mocked(WebviewWindow.getByLabel).mockResolvedValue(mockWin as any);

      const mockRouter = {
        push: vi.fn().mockResolvedValue(undefined),
      };

      await openPluginPage(mockRouter as any, 'stock-ticker', { manage: '1' });
      expect(mockRouter.push).toHaveBeenCalledWith({
        path: '/plugin/stock-ticker',
        query: { manage: '1' },
      });
    });

    it('若独立窗口不存在，正常执行 router.push 进入插件', async () => {
      vi.mocked(WebviewWindow.getByLabel).mockResolvedValue(null);
      vi.mocked(getAllWebviewWindows).mockResolvedValue([]);

      const mockRouter = {
        push: vi.fn().mockResolvedValue(undefined),
      };

      await openPluginPage(mockRouter as any, 'stock-ticker', {});
      expect(mockRouter.push).toHaveBeenCalledWith({
        path: '/plugin/stock-ticker',
        query: {},
      });
    });
  });
});

describe('runExclusivePluginWindowOp', () => {
  it('同一插件的窗口操作严格串行执行', async () => {
    const { runExclusivePluginWindowOp } = await import('../windowSingleton');
    const order: string[] = [];
    const slow = runExclusivePluginWindowOp('serial-plugin', async () => {
      order.push('a:start');
      await new Promise(resolve => setTimeout(resolve, 20));
      order.push('a:end');
    });
    const fast = runExclusivePluginWindowOp('serial-plugin', async () => {
      order.push('b:start');
    });
    await Promise.all([slow, fast]);
    expect(order).toEqual(['a:start', 'a:end', 'b:start']);
  });

  it('前一个操作失败不会阻塞后续操作', async () => {
    const { runExclusivePluginWindowOp } = await import('../windowSingleton');
    const failing = runExclusivePluginWindowOp('fail-plugin', async () => {
      throw new Error('boom');
    });
    await expect(failing).rejects.toThrow('boom');
    await expect(runExclusivePluginWindowOp('fail-plugin', async () => 'ok')).resolves.toBe('ok');
  });
});
