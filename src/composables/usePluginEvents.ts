// @author ixxxxoooo
//! 插件事件监听 composable — 方便插件组件订阅生命周期事件

import { onMounted, onUnmounted } from 'vue';
import { fasty } from '@/services/fasty-api';
import type { ClipboardEntry } from '@/types';
import { logger } from '@/utils/logger';

type UnlistenFn = () => void;

/**
 * 插件事件 composable
 *
 * 在组件挂载时自动订阅事件，卸载时自动取消订阅。
 *
 * @example
 * ```vue
 * <script setup>
 * import { usePluginEvents } from '@/composables/usePluginEvents';
 *
 * usePluginEvents({
 *   onEnter: (data) => console.log('插件进入', data),
 *   onThemeChanged: (theme) => console.log('主题变化', theme),
 * });
 * </script>
 * ```
 */
export function usePluginEvents(handlers: {
  /** 插件被激活进入 */
  onEnter?: (payload: { pluginId: string; code: string }) => void;
  /** 插件退出/隐藏 */
  onOut?: (payload: { pluginId: string }) => void;
  /** 插件分离为独立窗口 */
  onDetach?: (payload: { pluginId: string; windowLabel: string }) => void;
  /** 主题切换 */
  onThemeChanged?: (theme: 'dark' | 'light') => void;
  /** 剪贴板内容变化 */
  onClipboardChange?: (entry: ClipboardEntry) => void;
  /** 插件间跳转 */
  onRedirect?: (payload: { pluginId: string; payload?: unknown }) => void;
}) {
  const unlisteners: UnlistenFn[] = [];

  onMounted(async () => {
    logger.debug('usePluginEvents', '注册事件监听');

    if (handlers.onEnter) {
      const unlisten = await fasty.onPluginEnter(handlers.onEnter);
      unlisteners.push(unlisten);
    }
    if (handlers.onOut) {
      const unlisten = await fasty.onPluginOut(handlers.onOut);
      unlisteners.push(unlisten);
    }
    if (handlers.onDetach) {
      const unlisten = await fasty.onPluginDetach(handlers.onDetach);
      unlisteners.push(unlisten);
    }
    if (handlers.onThemeChanged) {
      const unlisten = await fasty.onThemeChanged(handlers.onThemeChanged);
      unlisteners.push(unlisten);
    }
    if (handlers.onClipboardChange) {
      const unlisten = await fasty.onClipboardChange(handlers.onClipboardChange);
      unlisteners.push(unlisten);
    }
    if (handlers.onRedirect) {
      const unlisten = await fasty.onPluginRedirect(handlers.onRedirect);
      unlisteners.push(unlisten);
    }
  });

  onUnmounted(() => {
    logger.debug('usePluginEvents', `取消 ${unlisteners.length} 个事件监听`);
    unlisteners.forEach((fn) => fn());
    unlisteners.length = 0;
  });
}
