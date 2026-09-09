// @author ixxxxoooo
// AI 聚合入口：Provider 会话清理与列表导出

import type { AiProviderDef, AiProviderId } from './types';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { openProviderWindow } from './aiPortalWindowManager';
import { AI_PROVIDERS, getProvider } from './providers';

/**
 * 清除指定官网本地会话（登出并重置）
 * 保留胶囊位置键，避免清缓存后布局丢失
 */
export async function clearProviderSession(providerId: AiProviderId): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  const safeUrl = JSON.stringify(provider.url);
  const posKey = JSON.stringify(`fasty-ai-capsule-pos:${providerId}`);
  const clearScript = `
try {
  var __pos = localStorage.getItem(${posKey});
  localStorage.clear();
  sessionStorage.clear();
  if (__pos) localStorage.setItem(${posKey}, __pos);
  location.href = ${safeUrl};
} catch(e) { console.warn('[Fasty] 清理存储失败', e); }
`.trim();

  try {
    await fasty.browser.eval(provider.windowId, clearScript);
  }
  catch (e: unknown) {
    logger.debug('ai-portal', '清理会话 eval 失败，重新打开窗口', e);
    await openProviderWindow(providerId);
    try {
      await fasty.browser.eval(provider.windowId, clearScript);
    }
    catch (retryErr: unknown) {
      logger.warn('ai-portal', '清理会话重试失败', retryErr);
    }
  }
}

/** 导出 Provider 列表供组件使用 */
export function listProviders(): AiProviderDef[] {
  return AI_PROVIDERS;
}
