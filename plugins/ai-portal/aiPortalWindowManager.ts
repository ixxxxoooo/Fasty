// @author ixxxxoooo
// AI 聚合入口：Provider 独立窗口生命周期管理

import type { AiPortalSettings, AiProviderId } from './types';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { ensureWindowSizeListener, loadSettings } from './aiPortalSettings';
import { generateCapsuleInjectionScript } from './capsuleInjectionScript';
import { AI_PROVIDERS, getProvider, resolveWindowSize } from './providers';

/**
 * 唤起或创建指定 Provider 的独立会话窗口
 *
 * 固定 windowId + hide_on_close 保证登录态与会话保活；各 Provider 窗口彼此独立；
 * 尺寸优先使用该 Provider 记忆值。
 */
export async function openProviderWindow(
  providerId: AiProviderId,
  settings?: Partial<AiPortalSettings>,
): Promise<string> {
  const provider = getProvider(providerId);
  if (!provider) {
    throw new Error(`未知 AI Provider: ${providerId}`);
  }

  await ensureWindowSizeListener();

  const currentSettings = await loadSettings();
  const merged: AiPortalSettings = {
    ...currentSettings,
    ...settings,
    enabledProviders: {
      ...currentSettings.enabledProviders,
      ...(settings?.enabledProviders || {}),
    },
    windowSizes: {
      ...currentSettings.windowSizes,
      ...(settings?.windowSizes || {}),
    },
  };

  const { width, height } = resolveWindowSize(merged, providerId);
  const initScript = generateCapsuleInjectionScript(providerId, merged.alwaysOnTop);

  return await fasty.browser.open(provider.url, {
    id: provider.windowId,
    title: provider.name,
    width,
    height,
    always_on_top: merged.alwaysOnTop,
    resizable: true,
    center: true,
    hide_on_close: true,
    initialization_script: initScript,
  });
}

/** 聚焦已有窗口，不存在则重新打开 */
export async function focusProviderWindow(providerId: AiProviderId): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await ensureWindowSizeListener();
    await fasty.browser.show(provider.windowId);
  }
  catch (e: unknown) {
    logger.debug('ai-portal', '聚焦窗口失败，重新打开', e);
    await openProviderWindow(providerId);
  }
}

/** 隐藏指定窗口 */
export async function hideProviderWindow(providerId: AiProviderId): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await fasty.browser.hide(provider.windowId);
  }
  catch (e: unknown) {
    logger.debug('ai-portal', '隐藏窗口失败', e);
  }
}

/** 关闭并销毁指定窗口 */
export async function closeProviderWindow(providerId: AiProviderId): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await fasty.browser.close(provider.windowId);
  }
  catch (e: unknown) {
    logger.debug('ai-portal', '关闭窗口失败', e);
  }
}

/** 重新加载会话网页 */
export async function reloadProviderSession(providerId: AiProviderId): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await fasty.browser.navigate(provider.windowId, provider.url);
  }
  catch (e: unknown) {
    logger.debug('ai-portal', '重新加载会话失败，重新打开窗口', e);
    await openProviderWindow(providerId);
  }
}

/** 设置窗口置顶 */
export async function setProviderAlwaysOnTop(providerId: AiProviderId, flag: boolean): Promise<void> {
  const provider = getProvider(providerId);
  if (!provider)
    return;
  try {
    await fasty.browser.setAlwaysOnTop(provider.windowId, flag);
  }
  catch (e: unknown) {
    logger.debug('ai-portal', '设置窗口置顶失败', e);
  }
}

/** 检查窗口是否在活跃列表中 */
export async function checkProviderWindowActive(providerId: AiProviderId): Promise<boolean> {
  const provider = getProvider(providerId);
  if (!provider)
    return false;
  try {
    const list = await fasty.browser.list();
    if (Array.isArray(list)) {
      return list.some(item => item.id === provider.windowId);
    }
  }
  catch (e: unknown) {
    logger.debug('ai-portal', '检查窗口活跃状态失败', e);
  }
  return false;
}

/** 批量查询所有 Provider 窗口活跃状态 */
export async function checkAllWindowsActive(): Promise<Record<AiProviderId, boolean>> {
  const result = Object.fromEntries(AI_PROVIDERS.map(p => [p.id, false])) as Record<AiProviderId, boolean>;

  try {
    const list = await fasty.browser.list();
    if (Array.isArray(list)) {
      const ids = new Set(list.map(item => item.id));
      for (const p of AI_PROVIDERS) {
        result[p.id] = ids.has(p.windowId);
      }
    }
  }
  catch (e: unknown) {
    logger.debug('ai-portal', '批量查询窗口活跃状态失败', e);
  }
  return result;
}
