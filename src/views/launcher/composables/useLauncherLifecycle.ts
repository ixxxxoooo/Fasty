// @author ixxxxoooo
// Launcher 生命周期 — 挂载/激活/卸载协调与状态重置

import type { Ref } from 'vue';
import type { RouteLocationNormalizedLoaded } from 'vue-router';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { onActivated, onDeactivated, onMounted, onUnmounted } from 'vue';
import { usePluginsStore } from '@/stores/plugins';
import { useRecentStore } from '@/stores/recent';
import { useSearchStore } from '@/stores/search';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';
import { preloadPluginComponent } from '@/utils/pluginRegistry';
import { hideRouteCover } from '@/utils/routeCover';

/** 主窗标准高度 */
const STANDARD_HEIGHT = 560;

interface UseLauncherLifecycleOptions {
  route: RouteLocationNormalizedLoaded
  showActionPanel: Ref<boolean>
  focusSearchInput: (selectAll?: boolean) => void
  registerGlobalListeners: () => void
  unregisterGlobalListeners: () => void
  loadDefaultPluginItems: () => Promise<void>
  resetFileSearch: () => void
  resetPastedImage: () => void
  resetMatchPanel: () => void
  resetVisibleCount: () => void
  setupDragListeners: (handleFileDrop: (paths: string[]) => void) => Promise<void>
  handleFileDrop: (paths: string[]) => void
  cleanupDragListeners: () => void
  cleanupFileSearch: () => void
  scrollToTop?: () => void
}

export function useLauncherLifecycle(options: UseLauncherLifecycleOptions) {
  const {
    route,
    showActionPanel,
    focusSearchInput,
    registerGlobalListeners,
    unregisterGlobalListeners,
    loadDefaultPluginItems,
    resetFileSearch,
    resetPastedImage,
    resetMatchPanel,
    resetVisibleCount,
    setupDragListeners,
    handleFileDrop,
    cleanupDragListeners,
    cleanupFileSearch,
    scrollToTop,
  } = options;

  const searchStore = useSearchStore();
  const settingsStore = useSettingsStore();
  const pluginsStore = usePluginsStore();
  const recentStore = useRecentStore();

  /** Tauri 系统事件监听清理列表 */
  const eventUnlisteners: (() => void)[] = [];

  /**
   * 清空主窗口所有搜索输入与状态（从插件返回或需要彻底重置时调用）
   */
  function clearLauncherState() {
    searchStore.clearSearch();
    resetPastedImage();
    resetFileSearch();
    showActionPanel.value = false;
    resetMatchPanel();
    resetVisibleCount();
    scrollToTop?.();
  }

  /** Launcher 挂载时加载默认列表与设置 */
  onMounted(async () => {
    focusSearchInput();
    registerGlobalListeners();
    hideRouteCover();

    // 事件监听并行注册，不阻塞 notify_launcher_ui_ready
    const registerListeners = async () => {
      try {
        const unlistenIndex = await listen('plugin-index-ready', () => {
          void loadDefaultPluginItems();
          if (pluginsStore.plugins.length === 0) {
            void pluginsStore.loadPlugins(true);
          }
        });
        const unlistenShown = await listen('fasty:window-shown', () => {
          logger.warn(
            'launcher',
            `[window-shown] route=${route.path}, plugins=${pluginsStore.plugins.length}, recent=${recentStore.topRecent.length}`,
          );
          if (route.path === '/') {
            clearLauncherState();
            focusSearchInput(true);
            // 后台刷新默认列表（IPC 返回前 displayResults 仍有 pluginsStore 兜底）
            void loadDefaultPluginItems();
            try {
              void invoke('set_expend_height', { height: STANDARD_HEIGHT });
            }
            catch (e: unknown) {
              logger.debug('launcher', '恢复窗口高度失败（非 Tauri 环境可忽略）', e);
            }
          }
        });
        const unlistenTauriFocus = await listen('tauri://focus', () => {
          if (route.path === '/') {
            focusSearchInput();
          }
        });
        eventUnlisteners.push(unlistenIndex, unlistenShown, unlistenTauriFocus);
      }
      catch (e: unknown) {
        logger.debug('launcher', '注册窗口事件监听失败（非 Tauri 环境可忽略）', e);
      }
    };
    void registerListeners();

    if (!settingsStore.isLoaded) {
      void settingsStore.loadSettings();
    }
    void recentStore.load();
    if (pluginsStore.plugins.length === 0 && !pluginsStore.isLoading) {
      void pluginsStore.loadPlugins();
    }
    void loadDefaultPluginItems();
    clearLauncherState();

    // 等浏览器完成首帧合成（2 个 rAF）后再放行
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    });
    try {
      await invoke('notify_launcher_ui_ready');
    }
    catch (e: unknown) {
      logger.debug('launcher', '通知 UI 就绪失败（非 Tauri 环境可忽略）', e);
    }

    const preloadIds = [
      'clipboard-history',
      'translator',
      'ai-chat',
      'memo',
      'json-formatter',
      'screenshot',
      'calc-pad',
    ];
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
    const runPreload = () => {
      for (const id of preloadIds) {
        void preloadPluginComponent(id);
      }
    };
    if (typeof idle === 'function') {
      idle(runPreload);
    }
    else {
      setTimeout(runPreload, 800);
    }

    try {
      await invoke('set_expend_height', { height: STANDARD_HEIGHT });
    }
    catch (e: unknown) {
      logger.debug('launcher', '设置窗口高度失败（非 Tauri 环境可忽略）', e);
    }

    await setupDragListeners(handleFileDrop);
  });

  onUnmounted(() => {
    cleanupFileSearch();
    unregisterGlobalListeners();
    eventUnlisteners.forEach(fn => fn());
    cleanupDragListeners();
  });

  /** KeepAlive 从插件返回时揭开遮罩、清空状态并重新聚焦与绑定监听 */
  onActivated(() => {
    hideRouteCover();
    clearLauncherState();
    registerGlobalListeners();
    focusSearchInput(false);
  });

  /** KeepAlive 进入后台时卸载监听 */
  onDeactivated(() => {
    unregisterGlobalListeners();
  });

  return {
    clearLauncherState,
  };
}
