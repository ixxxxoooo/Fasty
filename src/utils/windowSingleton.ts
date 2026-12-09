// @author ixxxxoooo
/**
 * 插件独立窗口单例管理工具
 * 负责检测并激活已存在的插件独立窗口，避免重复打开多个悬浮窗
 */
import { getAllWebviewWindows, WebviewWindow } from '@tauri-apps/api/webviewWindow';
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

/** 唤醒窗口：解除最小化 → 显示 → 聚焦（单一入口，避免各处重复实现） */
export async function activateWindow(win: WebviewWindow): Promise<void> {
  if (typeof win.unminimize === 'function')
    await win.unminimize();
  if (typeof win.show === 'function')
    await win.show();
  if (typeof win.setFocus === 'function')
    await win.setFocus();
}

/** 各插件正在进行的窗口操作队列（按插件 ID 串行） */
const pendingWindowOps = new Map<string, Promise<unknown>>();

/**
 * 按插件 ID 串行执行「查找 → 聚焦/新建」窗口操作
 *
 * 快速连点时第二次调用会等待第一次完成，从而能查到刚创建的单例窗口，避免开出两个窗口。
 */
export function runExclusivePluginWindowOp<T>(pluginId: string, task: () => Promise<T>): Promise<T> {
  const previous = pendingWindowOps.get(pluginId) ?? Promise.resolve();
  const next = previous.then(task, task);
  const cleanup = (): void => {
    if (pendingWindowOps.get(pluginId) === next)
      pendingWindowOps.delete(pluginId);
  };
  pendingWindowOps.set(pluginId, next);
  next.then(cleanup, cleanup);
  return next;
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
    await activateWindow(win);
    return true;
  }
  catch (e: unknown) {
    logger.debug('windowSingleton', '聚焦插件独立窗口失败', e);
    return false;
  }
}
