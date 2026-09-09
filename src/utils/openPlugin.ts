// @author ixxxxoooo
/**
 * 进入插件的统一导航 — 先预热 chunk 再跳转，避免路由切换时空一帧闪白
 * autoOpen / miniWindow 插件直接拉起分离窗并隐藏主窗，避免主窗露出空白 Launcher
 */
import type { RouteLocationRaw, Router } from 'vue-router';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { getPluginRtSetting } from '@/composables/usePluginRuntimeSettings';
import { loadPluginData } from '@/composables/usePluginStorage';
import { usePluginsStore } from '@/stores/plugins';
import { logger } from '@/utils/logger';
import { preloadPluginComponent } from '@/utils/pluginRegistry';
import { spawnPluginDetachWindow } from '@/utils/spawnPluginDetachWindow';
import { focusPluginWindowIfOpen } from '@/utils/windowSingleton';

/** 主窗标准高度 */
const LAUNCHER_STANDARD_HEIGHT = 560;

/** openPluginPage 返回值：是否已通过分离窗处理（调用方不应再 clearLauncherState） */
export interface OpenPluginResult {
  /** true = 已拉起分离窗并隐藏主窗，主窗列表状态应保留到下次唤醒再清 */
  detached: boolean
}

/**
 * 判断插件是否应直接以分离窗打开（不经过主窗插件页）
 * 优先级：pluginData.miniWindow > 用户 auto_detach > manifest autoOpen
 */
async function shouldAutoDetach(pluginId: string): Promise<{
  detach: boolean
  pluginData: Record<string, unknown>
}> {
  const pluginData: Record<string, unknown> = {};
  try {
    await loadPluginData(pluginId, pluginData);
  }
  catch (e: unknown) {
    logger.debug('openPlugin', '预加载插件数据失败（可忽略）', e);
  }

  // 股票等插件可用 miniWindow 显式关闭自动分离
  if (typeof pluginData.miniWindow === 'boolean') {
    return { detach: pluginData.miniWindow, pluginData };
  }

  const autoDetachRt = await getPluginRtSetting(pluginId, 'auto_detach');
  if (autoDetachRt) {
    return { detach: true, pluginData };
  }

  try {
    const pluginsStore = usePluginsStore();
    const plugin = pluginsStore.plugins.find(p => p.id === pluginId);
    const autoOpen = plugin?.pluginSetting?.detach?.autoOpen ?? false;
    return { detach: autoOpen, pluginData };
  }
  catch (e: unknown) {
    logger.debug('openPlugin', '读取 autoOpen 配置失败', e);
    return { detach: false, pluginData };
  }
}

/** 隐藏主窗并复位高度（不清空列表状态，避免主窗仍可见时露出「只剩最近使用」） */
async function hideMainLauncher(): Promise<void> {
  try {
    const mainWin = getCurrentWebviewWindow();
    if (!mainWin || (mainWin.label !== 'launcher' && mainWin.label !== 'main' && mainWin.label !== 'test')) {
      return;
    }
    try {
      await invoke('set_expend_height', { height: LAUNCHER_STANDARD_HEIGHT });
    }
    catch (e: unknown) {
      logger.debug('openPlugin', '复位主窗高度失败（非 Tauri 可忽略）', e);
    }
    try {
      await invoke('hide_window');
    }
    catch {
      await mainWin.hide();
    }
  }
  catch (e: unknown) {
    logger.debug('openPlugin', '隐藏主窗口失败（非 Tauri 环境可忽略）', e);
  }
}

/**
 * 预热并打开插件页
 * @param router Vue Router 实例
 * @param pluginId 插件 ID
 * @param query 可选查询参数（command / text 等）
 * @returns 是否已分离处理（true 时调用方不要 clearLauncherState）
 */
export async function openPluginPage(
  router: Router,
  pluginId: string,
  query: Record<string, string> = {},
): Promise<OpenPluginResult> {
  if (!pluginId)
    return { detached: false };

  // 1. 若为单例插件且非显式要求管理模式（manage !== '1'），优先聚焦已有独立窗口
  if (query.manage !== '1') {
    const focused = await focusPluginWindowIfOpen(pluginId);
    if (focused) {
      // 先藏主窗，不清列表——下次唤醒再由 window-shown 清空
      await hideMainLauncher();
      logger.info('openPlugin', `聚焦已有分离窗并隐藏主窗: ${pluginId}`);
      return { detached: true };
    }

    // 1.5 autoOpen / miniWindow：直接拉起分离窗，主窗不进入插件页
    const { detach, pluginData } = await shouldAutoDetach(pluginId);
    if (detach) {
      const pluginsStore = usePluginsStore();
      const plugin = pluginsStore.plugins.find(p => p.id === pluginId);
      const title = plugin?.name || pluginId;

      void preloadPluginComponent(pluginId);

      // 先藏主窗再创建子窗；故意不 clearSearch，避免主窗未藏住时列表被清成「仅最近使用」
      const result = await spawnPluginDetachWindow({
        pluginId,
        title,
        plugin: plugin ?? null,
        pluginData,
        hideLauncher: true,
      });

      if (result.ok) {
        logger.info('openPlugin', `autoOpen 插件直接分离: ${pluginId}`);
        return { detached: true };
      }
      logger.warn('openPlugin', `直接分离失败，回退主窗打开: ${pluginId}`);
    }
  }

  // 2. 先拉齐异步组件，再 push，避免 PluginView 首帧空白
  await preloadPluginComponent(pluginId);
  const loc: RouteLocationRaw = {
    path: `/plugin/${pluginId}`,
    query,
  };
  await router.push(loc);
  return { detached: false };
}
