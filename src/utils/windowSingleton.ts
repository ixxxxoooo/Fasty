// @author ixxxxoooo
/**
 * 插件独立窗口单例管理工具
 * 负责检测并激活已存在的插件独立窗口，避免重复打开多个悬浮窗
 */
import type { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { usePluginsStore } from '@/stores/plugins';
import { logger } from '@/utils/logger';

/**
 * 判断插件是否为单例模式（已有打开窗口时禁止重复新建）
 * @param pluginId 插件 ID
 */
export function isPluginSingleton(pluginId: string): boolean {
  if (!pluginId)
    return false;

  // 股票盯盘插件强制单例
  if (pluginId === 'stock-ticker')
    return true;

  try {
    const pluginsStore = usePluginsStore();
    const plugin = pluginsStore.plugins.find(p => p.id === pluginId);
    if (!plugin)
      return false;

    // 优先检查 detach.singleton 或 detach.single
    if (plugin.pluginSetting?.detach?.singleton === true || plugin.pluginSetting?.detach?.single === true)
      return true;
    if (plugin.pluginSetting?.single === true)
      return true;
  }
  catch (e: unknown) {
    logger.debug('windowSingleton', '判断插件单例模式失败', e);
  }
  return false;
}

/**
 * 查找指定插件当前是否已有运行中的独立窗口
 * @param pluginId 插件 ID
 */
export async function findExistingPluginWindow(pluginId: string): Promise<WebviewWindow | null> {
  if (!pluginId)
    return null;
  try {
    const { WebviewWindow, getAllWebviewWindows } = await import('@tauri-apps/api/webviewWindow');
    // 1. 优先根据确定性单例 label 快速点查
    const exact = await WebviewWindow.getByLabel(`plugin-window-${pluginId}`);
    if (exact)
      return exact;

    // 2. 兼容并遍历所有以 plugin-${pluginId}- 或 plugin-window-${pluginId} 开头的窗口
    const all
      = typeof getAllWebviewWindows === 'function'
        ? await getAllWebviewWindows()
        : typeof WebviewWindow.getAll === 'function'
          ? await WebviewWindow.getAll()
          : [];

    const found = all.find(
      (w: WebviewWindow) =>
        w.label === `plugin-window-${pluginId}`
        || w.label === `plugin-${pluginId}`
        || w.label.startsWith(`plugin-${pluginId}-`),
    );
    return found ?? null;
  }
  catch (e: unknown) {
    logger.debug('windowSingleton', '查找插件独立窗口失败', e);
    return null;
  }
}

/**
 * 若插件独立窗口已存在，则将其唤醒激活（解除最小化、置顶并聚焦）
 * @param pluginId 插件 ID
 * @returns 是否成功激活已存在的独立窗口
 */
export async function focusPluginWindowIfOpen(pluginId: string): Promise<boolean> {
  if (!isPluginSingleton(pluginId))
    return false;

  const win = await findExistingPluginWindow(pluginId);
  if (!win)
    return false;

  try {
    if (typeof win.unminimize === 'function')
      await win.unminimize();
    if (typeof win.show === 'function')
      await win.show();
    if (typeof win.setFocus === 'function')
      await win.setFocus();
    return true;
  }
  catch (e: unknown) {
    logger.debug('windowSingleton', '聚焦插件独立窗口失败', e);
    return false;
  }
}
