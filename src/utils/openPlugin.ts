// @author ixxxxoooo
/**
 * 进入插件的统一导航 — 先预热 chunk 再跳转，避免路由切换时空一帧闪白
 */
import type { RouteLocationRaw, Router } from 'vue-router';
import { preloadPluginComponent } from '@/utils/pluginRegistry';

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
  // 先拉齐异步组件，再 push，避免 PluginView 首帧空白
  await preloadPluginComponent(pluginId);
  const loc: RouteLocationRaw = {
    path: `/plugin/${pluginId}`,
    query,
  };
  await router.push(loc);
}
