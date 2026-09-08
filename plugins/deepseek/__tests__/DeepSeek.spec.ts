// @author ixxxxoooo
// ! DeepSeek 插件核心逻辑与组件测试

import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import DeepSeek from '../DeepSeek.vue';

import {
  checkDeepSeekWindowActive,
  clearDeepSeekSession,
  DEEPSEEK_URL,
  DEEPSEEK_WINDOW_ID,
  DEFAULT_SETTINGS,
  focusDeepSeekWindow,
  loadSettings,
  openDeepSeekWindow,
  reloadDeepSeekSession,
  saveSettings,
  setDeepSeekAlwaysOnTop,
} from '../deepseekUtils';

// Mock vue-router
let mockRouteQuery: Record<string, string> = { command: 'settings' };
const mockReplace = vi.fn().mockResolvedValue(undefined);

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mockRouteQuery }),
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
}));

vi.mock('@/services/tauri', () => ({
  hideWindow: () => mockHideWindow(),
}));

// Mock fasty-api
const mockUbrowserOpen = vi.fn().mockResolvedValue('ubrowser_deepseek');
const mockUbrowserShow = vi.fn().mockResolvedValue(undefined);
const mockUbrowserHide = vi.fn().mockResolvedValue(undefined);
const mockUbrowserClose = vi.fn().mockResolvedValue(undefined);
const mockUbrowserNavigate = vi.fn().mockResolvedValue(undefined);
const mockUbrowserSetAlwaysOnTop = vi.fn().mockResolvedValue(undefined);
const mockUbrowserList = vi.fn().mockResolvedValue([{ id: 'ubrowser_deepseek', url: 'https://chat.deepseek.com' }]);
const mockUbrowserEval = vi.fn().mockResolvedValue(undefined);
const mockDbGet = vi.fn().mockResolvedValue(null);
const mockDbPut = vi.fn().mockResolvedValue(true);
const mockHideWindow = vi.fn().mockResolvedValue(undefined);
const mockShellOpenUrl = vi.fn().mockResolvedValue(undefined);

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    hideWindow: () => mockHideWindow(),
    shellOpenUrl: (...args: unknown[]) => mockShellOpenUrl(...args),
    ubrowser: {
      open: (...args: unknown[]) => mockUbrowserOpen(...args),
      show: (...args: unknown[]) => mockUbrowserShow(...args),
      hide: (...args: unknown[]) => mockUbrowserHide(...args),
      close: (...args: unknown[]) => mockUbrowserClose(...args),
      navigate: (...args: unknown[]) => mockUbrowserNavigate(...args),
      setAlwaysOnTop: (...args: unknown[]) => mockUbrowserSetAlwaysOnTop(...args),
      list: (...args: unknown[]) => mockUbrowserList(...args),
      eval: (...args: unknown[]) => mockUbrowserEval(...args),
    },
    db: {
      get: (...args: unknown[]) => mockDbGet(...args),
      put: (...args: unknown[]) => mockDbPut(...args),
    },
    shell: {
      openExternal: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

describe('deepseekUtils 窗口管理与生命周期测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('默认配置初始化应符合预期', () => {
    expect(DEFAULT_SETTINGS.autoSummon).toBe(true);
    expect(DEFAULT_SETTINGS.alwaysOnTop).toBe(false);
    expect(DEFAULT_SETTINGS.width).toBe(1100);
    expect(DEFAULT_SETTINGS.height).toBe(780);
  });

  it('loadSettings 读取不到存储时回退到默认设置', async () => {
    const settings = await loadSettings();
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('saveSettings 与 loadSettings 能正确持久化配置', async () => {
    const custom = { autoSummon: false, alwaysOnTop: true, width: 1200, height: 800 };
    await saveSettings(custom);
    const loaded = await loadSettings();
    expect(loaded).toEqual(custom);
  });

  it('openDeepSeekWindow 应以正确参数调用 fasty.ubrowser.open', async () => {
    const winId = await openDeepSeekWindow({ alwaysOnTop: true });
    expect(mockUbrowserOpen).toHaveBeenCalledWith(DEEPSEEK_URL, {
      id: DEEPSEEK_WINDOW_ID,
      title: 'DeepSeek',
      width: 1100,
      height: 780,
      always_on_top: true,
      resizable: true,
      center: true,
      hide_on_close: true,
      initialization_script: expect.stringContaining('fasty-ds-capsule'),
    });
    expect(winId).toBe('ubrowser_deepseek');
  });

  it('focusDeepSeekWindow 应调用 fasty.ubrowser.show', async () => {
    await focusDeepSeekWindow();
    expect(mockUbrowserShow).toHaveBeenCalledWith(DEEPSEEK_WINDOW_ID);
  });

  it('reloadDeepSeekSession 应导航回 DeepSeek 官方首页', async () => {
    await reloadDeepSeekSession();
    expect(mockUbrowserNavigate).toHaveBeenCalledWith(DEEPSEEK_WINDOW_ID, DEEPSEEK_URL);
  });

  it('setDeepSeekAlwaysOnTop 应正确调用置顶 API', async () => {
    await setDeepSeekAlwaysOnTop(true);
    expect(mockUbrowserSetAlwaysOnTop).toHaveBeenCalledWith(DEEPSEEK_WINDOW_ID, true);
  });

  it('checkDeepSeekWindowActive 应能识别窗口是否已在活跃列表中', async () => {
    const isActive = await checkDeepSeekWindowActive();
    expect(isActive).toBe(true);

    mockUbrowserList.mockResolvedValueOnce([]);
    const isInactive = await checkDeepSeekWindowActive();
    expect(isInactive).toBe(false);
  });

  it('clearDeepSeekSession 应调用 eval 执行缓存清理', async () => {
    await clearDeepSeekSession();
    expect(mockUbrowserEval).toHaveBeenCalledWith(DEEPSEEK_WINDOW_ID, expect.stringContaining('localStorage.clear()'));
  });
});

describe('deepSeek.vue 组件渲染与交互测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockRouteQuery = { command: 'settings' };
  });

  it('设置模式下正确渲染标题、品牌徽标与操作卡片', async () => {
    const wrapper = mountWithI18n(DeepSeek);
    await flushPromises();

    expect(wrapper.find('.brand-title').text()).toBe('DeepSeek');
    expect(wrapper.find('.primary-launch-btn').exists()).toBe(true);
    expect(wrapper.find('.hero-toolbar').exists()).toBe(true);
    expect(wrapper.findAll('.feature-card').length).toBe(3);
    expect(wrapper.find('.preferences-panel').exists()).toBe(true);

    wrapper.unmount();
  });

  it('点击返回会话按钮应聚焦窗口并关闭 Launcher', async () => {
    const wrapper = mountWithI18n(DeepSeek);
    await flushPromises();

    const launchBtn = wrapper.find('.primary-launch-btn');
    await launchBtn.trigger('click');
    await flushPromises();

    expect(mockUbrowserShow).toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(mockHideWindow).toHaveBeenCalled();
    wrapper.unmount();
  });

  it('点击刷新按钮应触发 reloadDeepSeekSession', async () => {
    const wrapper = mountWithI18n(DeepSeek);
    await flushPromises();

    const buttons = wrapper.findAll('.toolbar-action-btn');
    const reloadBtn = buttons.find(b => b.text().includes('重新加载') || b.text().includes('Reload'));
    expect(reloadBtn).toBeDefined();

    await reloadBtn?.trigger('click');
    await flushPromises();

    expect(mockUbrowserNavigate).toHaveBeenCalled();
    wrapper.unmount();
  });

  it('点击置顶按钮应切换置顶状态', async () => {
    const wrapper = mountWithI18n(DeepSeek);
    await flushPromises();

    const buttons = wrapper.findAll('.toolbar-action-btn');
    const pinBtn = buttons.find(b => b.text().includes('置顶') || b.text().includes('Pin'));
    expect(pinBtn).toBeDefined();

    await pinBtn?.trigger('click');
    await flushPromises();

    expect(mockUbrowserSetAlwaysOnTop).toHaveBeenCalledWith(DEEPSEEK_WINDOW_ID, true);
    wrapper.unmount();
  });

  it('点击外部浏览器打开按钮应调用 fasty.shellOpenUrl', async () => {
    const wrapper = mountWithI18n(DeepSeek);
    await flushPromises();

    const buttons = wrapper.findAll('.toolbar-action-btn');
    const extBtn = buttons.find(b => b.text().includes('外部浏览器') || b.text().includes('Browser'));
    expect(extBtn).toBeDefined();

    await extBtn?.trigger('click');
    await flushPromises();

    expect(mockShellOpenUrl).toHaveBeenCalledWith(DEEPSEEK_URL);
    wrapper.unmount();
  });

  it('主启动器默认直达模式下应自动唤起窗口并隐藏启动器', async () => {
    mockRouteQuery = {};
    const wrapper = mountWithI18n(DeepSeek);
    await flushPromises();

    expect(mockUbrowserOpen).toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(mockHideWindow).toHaveBeenCalled();
    wrapper.unmount();
  });
});
