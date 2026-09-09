// @author ixxxxoooo
/**
 * 进入插件的统一导航 — 先预热 chunk 再跳转，避免路由切换时空一帧闪白
 */
import type { RouteLocationRaw, Router } from 'vue-router';
import { logger } from '@/utils/logger';
import { preloadPluginComponent } from '@/utils/pluginRegistry';
import { focusPluginWindowIfOpen } from '@/utils/windowSingleton';

/**
 * 预热并打开插件页
 * @param router Vue Router 实例
 * @param pluginId 插件 ID
 * @param query 可选查询参数（command / text 等）
 */
export async function openPluginPage(
  router: Router,
  pluginId: string,
  query: Record<string, string> = {},
): Promise<void> {
  if (!pluginId)
    return;

  // 1. 若为单例插件且非显式要求管理模式（manage !== '1'），优先聚焦已有独立窗口
  if (query.manage !== '1') {
    const focused = await focusPluginWindowIfOpen(pluginId);
    if (focused) {
      try {
        const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
        const mainWin = getCurrentWebviewWindow();
        if (mainWin && (mainWin.label === 'launcher' || mainWin.label === 'main' || mainWin.label === 'test')) {
          await mainWin.hide();
        }
      }
      catch (e: unknown) {
        logger.debug('openPlugin', '隐藏主窗口失败（非 Tauri 环境可忽略）', e);
      }
      return;
    }
  }

  // 2. 先拉齐异步组件，再 push，避免 PluginView 首帧空白
  await preloadPluginComponent(pluginId);
  const loc: RouteLocationRaw = {
    path: `/plugin/${pluginId}`,
    query,
  };
  await router.push(loc);
}
