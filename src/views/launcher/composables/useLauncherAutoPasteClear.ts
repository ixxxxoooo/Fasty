// @author ixxxxoooo
// Launcher 自动粘贴 / 自动清空搜索框

import type { RouteLocationNormalizedLoaded } from 'vue-router';
import { listen } from '@tauri-apps/api/event';
import { getCurrentInstance, onUnmounted } from 'vue';
import { getClipboardHistory } from '@/services/tauri';
import { useSearchStore } from '@/stores/search';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';
import { parseAutoClearDelayMs, parseAutoPasteWindowMs, resolveAutoPasteText } from './launcherAutoPasteClearUtils';

interface UseLauncherAutoPasteClearOptions {
  route: RouteLocationNormalizedLoaded
  /** 是否处于 Launcher 根路径（可覆盖 route 判断，便于测试） */
  isLauncherRoute?: () => boolean
  focusSearchInput: (selectAll?: boolean) => void
  clearLauncherState: () => void
  /** 事件监听器收集数组（与 lifecycle 共用清理） */
  eventUnlisteners: (() => void)[]
}

/**
 * 注册自动粘贴 / 自动清空逻辑。
 * 调用方需在注册窗口事件时传入共用的 eventUnlisteners。
 */
export function useLauncherAutoPasteClear(options: UseLauncherAutoPasteClearOptions): {
  tryAutoPaste: () => Promise<void>
  scheduleAutoClear: () => void
  cancelAutoClear: () => void
  registerListeners: () => Promise<void>
} {
  const { route, focusSearchInput, clearLauncherState, eventUnlisteners } = options;

  const searchStore = useSearchStore();
  const settingsStore = useSettingsStore();

  let clearTimer: ReturnType<typeof setTimeout> | null = null;

  function isOnLauncher(): boolean {
    if (options.isLauncherRoute)
      return options.isLauncherRoute();
    return route.path === '/';
  }

  /** 取消尚未触发的自动清空 */
  function cancelAutoClear(): void {
    if (clearTimer !== null) {
      clearTimeout(clearTimer);
      clearTimer = null;
    }
  }

  /** 搜索框隐藏后按设置调度自动清空 */
  function scheduleAutoClear(): void {
    cancelAutoClear();
    const delayMs = parseAutoClearDelayMs(settingsStore.autoClearSearch);
    if (delayMs === null)
      return;

    if (delayMs === 0) {
      clearLauncherState();
      return;
    }

    clearTimer = setTimeout(() => {
      clearTimer = null;
      clearLauncherState();
      logger.debug('launcher', '自动清空搜索框已触发');
    }, delayMs);
  }

  /** 呼出搜索框时按设置尝试自动粘贴剪贴板文本 */
  async function tryAutoPaste(): Promise<void> {
    if (!isOnLauncher())
      return;

    const windowMs = parseAutoPasteWindowMs(settingsStore.autoPasteSearch);
    if (windowMs === null)
      return;

    try {
      const history = await getClipboardHistory(1, 'text');
      const text = resolveAutoPasteText(history[0], windowMs);
      if (!text)
        return;
      searchStore.query = text;
      focusSearchInput(true);
      logger.debug('launcher', '自动粘贴搜索框已生效');
    }
    catch (e: unknown) {
      logger.warn('launcher', '自动粘贴搜索框失败', e);
    }
  }

  /** 窗口显示：取消清空并尝试粘贴 */
  async function onWindowShown(): Promise<void> {
    cancelAutoClear();
    if (isOnLauncher()) {
      focusSearchInput(true);
      await tryAutoPaste();
    }
  }

  /** 注册 Tauri 窗口显示/隐藏监听 */
  async function registerListeners(): Promise<void> {
    try {
      const unlistenShown = await listen('fasty:window-shown', () => {
        void onWindowShown();
      });
      const unlistenHidden = await listen('fasty:window-hidden', () => {
        scheduleAutoClear();
      });
      eventUnlisteners.push(unlistenShown, unlistenHidden);
    }
    catch (e: unknown) {
      logger.debug('launcher', '注册自动粘贴/清空窗口事件失败（非 Tauri 环境可忽略）', e);
    }
  }

  // 仅在组件 setup 中注册卸载清理（单测直接调用时跳过）
  if (getCurrentInstance()) {
    onUnmounted(() => {
      cancelAutoClear();
    });
  }

  return {
    tryAutoPaste,
    scheduleAutoClear,
    cancelAutoClear,
    registerListeners,
  };
}
