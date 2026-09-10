// @author ixxxxoooo
// AI 聚合入口：本地设置持久化与窗口尺寸记忆

import type { UnlistenFn } from '@tauri-apps/api/event';
import type { AiPortalSettings, BrowserResizedPayload } from './types';
import { listen } from '@tauri-apps/api/event';
import { createPluginDatabase } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { AI_PROVIDERS, DEFAULT_SETTINGS, SETTINGS_STORAGE_KEY } from './providers';

const database = createPluginDatabase('ai-portal');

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
  catch (e: unknown) {
    logger.debug('ai-portal', '从 localStorage 加载设置失败，尝试数据库', e);
  }

  try {
    const dbVal = await database.get('settings_v1');
    if (dbVal && typeof dbVal === 'string') {
      return mergeSettings(JSON.parse(dbVal));
    }
  }
  catch (e: unknown) {
    logger.debug('ai-portal', '从数据库加载设置失败，使用默认配置', e);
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
  catch (e: unknown) {
    logger.warn('ai-portal', '保存设置到 localStorage 失败', e);
  }
  try {
    await database.put('settings_v1', serialized);
  }
  catch (e: unknown) {
    logger.warn('ai-portal', '保存设置到数据库失败', e);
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
  catch (e: unknown) {
    logger.debug('ai-portal', '订阅窗口尺寸变更失败（非 Tauri 环境可忽略）', e);
  }
}
