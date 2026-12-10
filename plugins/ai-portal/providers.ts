// @author ixxxxoooo
// ! AI 官网 Provider 注册表（URL / 窗口 ID / Logo）

import type { AiPortalSettings, AiProviderDef, AiProviderId } from './types';

import logoChatgpt from './assets/chatgpt.svg';
import logoClaude from './assets/claude.svg';
import logoDeepseek from './assets/deepseek.svg';
import logoDoubao from './assets/doubao.svg';
import logoGemini from './assets/gemini.svg';
import logoGlm from './assets/glm.svg';
import logoKimi from './assets/kimi.svg';

/** 全部内置 Provider（顺序即设置页展示顺序） */
export const AI_PROVIDERS: AiProviderDef[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    url: 'https://chat.deepseek.com',
    windowId: 'fbrowser_ai_deepseek',
    logoFile: 'deepseek.svg',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    url: 'https://chatgpt.com',
    windowId: 'fbrowser_ai_chatgpt',
    logoFile: 'chatgpt.svg',
  },
  {
    id: 'claude',
    name: 'Claude',
    url: 'https://claude.ai',
    windowId: 'fbrowser_ai_claude',
    logoFile: 'claude.svg',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    url: 'https://gemini.google.com',
    windowId: 'fbrowser_ai_gemini',
    logoFile: 'gemini.svg',
  },
  {
    id: 'doubao',
    name: '豆包',
    url: 'https://www.doubao.com/chat/',
    windowId: 'fbrowser_ai_doubao',
    logoFile: 'doubao.svg',
  },
  {
    id: 'kimi',
    name: 'Kimi',
    url: 'https://kimi.moonshot.cn',
    windowId: 'fbrowser_ai_kimi',
    logoFile: 'kimi.svg',
  },
  {
    id: 'glm',
    name: 'GLM',
    url: 'https://chatglm.cn',
    windowId: 'fbrowser_ai_glm',
    logoFile: 'glm.svg',
  },
];

/** Vite 打包后的 logo URL 映射 */
export const PROVIDER_LOGO_URL: Record<AiProviderId, string> = {
  deepseek: logoDeepseek,
  chatgpt: logoChatgpt,
  claude: logoClaude,
  gemini: logoGemini,
  doubao: logoDoubao,
  kimi: logoKimi,
  glm: logoGlm,
};

export const SETTINGS_STORAGE_KEY = 'fasty-ai-portal-settings-v1';

export const DEFAULT_SETTINGS: AiPortalSettings = {
  alwaysOnTop: false,
  width: 1100,
  height: 780,
  enabledProviders: {
    deepseek: true,
    chatgpt: true,
    claude: true,
    gemini: true,
    doubao: true,
    kimi: true,
    glm: true,
  },
  windowSizes: {},
};

/** 读取某 Provider 应使用的窗口尺寸（优先独立记忆） */
export function resolveWindowSize(
  settings: AiPortalSettings,
  providerId: AiProviderId,
): { width: number, height: number } {
  const remembered = settings.windowSizes?.[providerId];
  return {
    width: remembered?.width || settings.width || DEFAULT_SETTINGS.width,
    height: remembered?.height || settings.height || DEFAULT_SETTINGS.height,
  };
}

/** 按 ID 查找 Provider */
export function getProvider(id: string): AiProviderDef | undefined {
  return AI_PROVIDERS.find(p => p.id === id);
}

/** 判断字符串是否为合法 Provider ID */
export function isProviderId(value: string): value is AiProviderId {
  return AI_PROVIDERS.some(p => p.id === value);
}
