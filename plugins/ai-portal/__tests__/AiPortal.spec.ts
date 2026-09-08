// @author ixxxxoooo
// ! AI Portal 聚合入口核心逻辑与组件测试

import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import AiPortal from '../AiPortal.vue';
import {
  checkProviderWindowActive,
  clearProviderSession,
  focusProviderWindow,
  generateCapsuleInjectionScript,
  loadSettings,
  openProviderWindow,
  reloadProviderSession,
  saveSettings,
  setProviderAlwaysOnTop,
} from '../aiPortalUtils';
import { AI_PROVIDERS, DEFAULT_SETTINGS, getProvider, isProviderId, PLUGIN_ID, resolveWindowSize } from '../providers';

let mockRouteQuery: Record<string, string> = { command: 'settings' };
const mockReplace = vi.fn().mockResolvedValue(undefined);

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mockRouteQuery }),
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
}));

vi.mock('@/services/tauri', () => ({
  hideWindow: () => mockHideWindow(),
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));

const mockUbrowserOpen = vi.fn().mockResolvedValue('ubrowser_ai_deepseek');
const mockUbrowserShow = vi.fn().mockResolvedValue(undefined);
const mockUbrowserNavigate = vi.fn().mockResolvedValue(undefined);
const mockUbrowserSetAlwaysOnTop = vi.fn().mockResolvedValue(undefined);
const mockUbrowserList = vi.fn().mockResolvedValue([{ id: 'ubrowser_ai_deepseek', url: 'https://chat.deepseek.com' }]);
const mockUbrowserEval = vi.fn().mockResolvedValue(undefined);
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
      hide: vi.fn().mockResolvedValue(undefined),
      close: vi.fn().mockResolvedValue(undefined),
      navigate: (...args: unknown[]) => mockUbrowserNavigate(...args),
      setAlwaysOnTop: (...args: unknown[]) => mockUbrowserSetAlwaysOnTop(...args),
      list: (...args: unknown[]) => mockUbrowserList(...args),
      eval: (...args: unknown[]) => mockUbrowserEval(...args),
    },
    db: {
      get: vi.fn().mockResolvedValue(null),
      put: (...args: unknown[]) => mockDbPut(...args),
    },
    shell: {
      openExternal: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

describe('aiPortal providers 注册表', () => {
  it('应包含 6 个官网 Provider', () => {
    expect(AI_PROVIDERS).toHaveLength(6);
    expect(AI_PROVIDERS.map(p => p.id)).toEqual(['deepseek', 'chatgpt', 'gemini', 'doubao', 'kimi', 'glm']);
  });

  it('每个 Provider 应有独立 windowId 与 URL', () => {
    const windowIds = new Set(AI_PROVIDERS.map(p => p.windowId));
    expect(windowIds.size).toBe(6);
    for (const p of AI_PROVIDERS) {
      expect(p.url.startsWith('https://')).toBe(true);
      expect(p.windowId.startsWith('ubrowser_ai_')).toBe(true);
    }
  });

  it('isProviderId / getProvider / resolveWindowSize 应正确', () => {
    expect(isProviderId('deepseek')).toBe(true);
    expect(isProviderId('settings')).toBe(false);
    expect(getProvider('kimi')?.name).toBe('Kimi');
    const size = resolveWindowSize(
      {
        ...DEFAULT_SETTINGS,
        windowSizes: { chatgpt: { width: 1400, height: 900 } },
      },
      'chatgpt',
    );
    expect(size).toEqual({ width: 1400, height: 900 });
    expect(resolveWindowSize(DEFAULT_SETTINGS, 'gemini')).toEqual({
      width: DEFAULT_SETTINGS.width,
      height: DEFAULT_SETTINGS.height,
    });
  });
});

describe('aiPortalUtils 窗口管理', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('默认配置应符合预期', () => {
    expect(DEFAULT_SETTINGS.alwaysOnTop).toBe(false);
    expect(DEFAULT_SETTINGS.width).toBe(1100);
    expect(DEFAULT_SETTINGS.windowSizes).toEqual({});
  });

  it('saveSettings / loadSettings 应双向持久化含 windowSizes', async () => {
    await saveSettings({
      ...DEFAULT_SETTINGS,
      alwaysOnTop: true,
      windowSizes: { deepseek: { width: 1280, height: 800 } },
    });
    expect(localStorage.getItem('fasty-ai-portal-settings-v1')).toBeTruthy();
    expect(mockDbPut).toHaveBeenCalledWith(PLUGIN_ID, 'settings_v1', expect.any(String));

    const loaded = await loadSettings();
    expect(loaded.alwaysOnTop).toBe(true);
    expect(loaded.windowSizes.deepseek).toEqual({ width: 1280, height: 800 });
  });

  it('openProviderWindow 应使用独立尺寸记忆与注入脚本', async () => {
    await saveSettings({
      ...DEFAULT_SETTINGS,
      windowSizes: { chatgpt: { width: 1333, height: 777 } },
    });
    await openProviderWindow('chatgpt', { alwaysOnTop: true });
    expect(mockUbrowserOpen).toHaveBeenCalledWith(
      'https://chatgpt.com',
      expect.objectContaining({
        id: 'ubrowser_ai_chatgpt',
        title: 'ChatGPT',
        width: 1333,
        height: 777,
        always_on_top: true,
        hide_on_close: true,
        initialization_script: expect.stringContaining('fasty-ai-capsule'),
      }),
    );
  });

  it('胶囊脚本应支持主题色、收起、拖动手柄与系统浏览器打开', () => {
    const script = generateCapsuleInjectionScript('gemini', false);
    expect(script).toContain('prefers-color-scheme: dark');
    expect(script).toContain('collapsed');
    expect(script).toContain('fasty-capsule-grip');
    expect(script).toContain('mousedown');
    expect(script).toContain('fasty-ai-capsule-pos:');
    expect(script).toContain('fasty://action/open-external?url=');
    expect(script).toContain('fasty://action/settings?plugin=ai-portal');
    expect(script).toContain('fasty://action/pin');
  });

  it('focus / reload / pin / clear / active 应路由到正确窗口', async () => {
    await focusProviderWindow('deepseek');
    expect(mockUbrowserShow).toHaveBeenCalledWith('ubrowser_ai_deepseek');

    await reloadProviderSession('doubao');
    expect(mockUbrowserNavigate).toHaveBeenCalledWith('ubrowser_ai_doubao', 'https://www.doubao.com/chat/');

    await setProviderAlwaysOnTop('kimi', true);
    expect(mockUbrowserSetAlwaysOnTop).toHaveBeenCalledWith('ubrowser_ai_kimi', true);

    await clearProviderSession('glm');
    expect(mockUbrowserEval).toHaveBeenCalledWith('ubrowser_ai_glm', expect.stringContaining('localStorage.clear'));
    expect(mockUbrowserEval).toHaveBeenCalledWith(
      'ubrowser_ai_glm',
      expect.stringContaining('fasty-ai-capsule-pos:glm'),
    );

    const active = await checkProviderWindowActive('deepseek');
    expect(active).toBe(true);
  });
});

describe('aiPortal.vue 组件行为', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockRouteQuery = { command: 'settings' };
  });

  it('settings 命令应展示聚合设置页且不自动打开浏览器', async () => {
    const wrapper = mountWithI18n(AiPortal);
    await flushPromises();
    expect(wrapper.text()).toMatch(/AI 聚合中文|AI Portal/);
    expect(wrapper.text()).toMatch(/DeepSeek|ChatGPT|Gemini|豆包|Kimi|GLM/);
    expect(mockUbrowserOpen).not.toHaveBeenCalled();
    expect(mockHideWindow).not.toHaveBeenCalled();
  });

  it('deepseek 命令应直接唤起对应窗口并隐藏启动器', async () => {
    mockRouteQuery = { command: 'deepseek' };
    mountWithI18n(AiPortal);
    await flushPromises();
    expect(mockUbrowserOpen).toHaveBeenCalledWith(
      'https://chat.deepseek.com',
      expect.objectContaining({ id: 'ubrowser_ai_deepseek' }),
    );
    expect(mockHideWindow).toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  it('chatgpt 命令应唤起 ChatGPT 独立窗口', async () => {
    mockRouteQuery = { command: 'chatgpt' };
    mountWithI18n(AiPortal);
    await flushPromises();
    expect(mockUbrowserOpen).toHaveBeenCalledWith(
      'https://chatgpt.com',
      expect.objectContaining({ id: 'ubrowser_ai_chatgpt' }),
    );
  });
});
