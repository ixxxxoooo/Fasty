// @author ixxxxoooo
// AI 聚合入口：本地设置持久化与窗口尺寸记忆

import type { UnlistenFn } from '@tauri-apps/api/event';
import type { AiPortalSettings, BrowserResizedPayload } from './types';
import { listen } from '@tauri-apps/api/event';
import { fasty } from '@/services/fasty-api';
import { AI_PROVIDERS, DEFAULT_SETTINGS, PLUGIN_ID, SETTINGS_STORAGE_KEY } from './providers';

/** 窗口尺寸变更监听（模块单例，避免重复订阅） */
let resizeUnlisten: UnlistenFn | null = null;
/** 尺寸写入防抖定时器 */
let resizeSaveTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * 合并默认配置，保证 enabledProviders / windowSizes 完整
 */
function mergeSettings(partial: Partial<AiPortalSettings>): AiPortalSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...partial,
    enabledProviders: {
      ...DEFAULT_SETTINGS.enabledProviders,
      ...(partial.enabledProviders || {}),
    },
    windowSizes: {
      ...(partial.windowSizes || {}),
    },
  };
}

/**
 * 读取本地持久化配置（localStorage + fasty.db 双写）
 */
export async function loadSettings(): Promise<AiPortalSettings> {
  try {
    const local = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (local) {
      return mergeSettings(JSON.parse(local));
    }
  }
  catch {
    // 忽略解析异常
  }

  try {
    const dbVal = await fasty.db.get(PLUGIN_ID, 'settings_v1');
    if (dbVal && typeof dbVal === 'string') {
      return mergeSettings(JSON.parse(dbVal));
    }
  }
  catch {
    // 忽略异常
  }

  return {
    ...DEFAULT_SETTINGS,
    enabledProviders: { ...DEFAULT_SETTINGS.enabledProviders },
    windowSizes: {},
  };
}

/**
 * 保存本地持久化配置
 */
export async function saveSettings(settings: AiPortalSettings): Promise<void> {
  const serialized = JSON.stringify(settings);
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
  }
  catch {
    // 忽略
  }
  try {
    await fasty.db.put(PLUGIN_ID, 'settings_v1', serialized);
  }
  catch {
    // 忽略
  }
}

/**
 * 订阅 browser 窗口尺寸变更，按 windowId 回写到对应 Provider 记忆
 * 插件未挂载时也可在打开窗口时确保已订阅
 */
export async function ensureWindowSizeListener(): Promise<void> {
  if (resizeUnlisten)
    return;

  try {
    resizeUnlisten = await listen<BrowserResizedPayload>('browser-resized', (event) => {
      const payload = event.payload;
      if (!payload?.id || !payload.width || !payload.height)
        return;

      const provider = AI_PROVIDERS.find(p => p.windowId === payload.id);
      if (!provider)
        return;

      const width = Math.round(payload.width);
      const height = Math.round(payload.height);
      if (width < 320 || height < 240)
        return;

      if (resizeSaveTimer)
        clearTimeout(resizeSaveTimer);

      resizeSaveTimer = setTimeout(() => {
        void (async () => {
          const settings = await loadSettings();
          const prev = settings.windowSizes[provider.id];
          if (prev && prev.width === width && prev.height === height)
            return;
          settings.windowSizes = {
            ...settings.windowSizes,
            [provider.id]: { width, height },
          };
          await saveSettings(settings);
        })();
      }, 280);
    });
  }
  catch {
    // 非 Tauri 环境（单测）忽略
  }
}
