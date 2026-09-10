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
import { useLauncherAutoPasteClear } from './useLauncherAutoPasteClear';

/** 主窗标准高度 */
const STANDARD_HEIGHT = 560;

interface UseLauncherLifecycleOptions {
  route: RouteLocationNormalizedLoaded
  showActionPanel: Ref<boolean>
  focusSearchInput: (selectAll?: boolean) => void
  registerGlobalListeners: () => void
  unregisterGlobalListeners: () => void
  /** 确保 pluginsStore + 默认列表就绪 */
  ensureDefaultListReady: () => Promise<void>
  resetFileSearch: () => void
  resetPastedImage: () => void
  resetMatchPanel: () => void
  resetVisibleCount: () => void
  setupDragListeners: (handleFileDrop: (paths: string[]) => void) => Promise<void>
  handleFileDrop: (paths: string[]) => void
  cleanupDragListeners: () => void
  cleanupFileSearch: () => void
}

export function useLauncherLifecycle(options: UseLauncherLifecycleOptions) {
  const {
    route,
    showActionPanel,
    focusSearchInput,
    registerGlobalListeners,
    unregisterGlobalListeners,
    ensureDefaultListReady,
    resetFileSearch,
    resetPastedImage,
    resetMatchPanel,
    resetVisibleCount,
    setupDragListeners,
    handleFileDrop,
    cleanupDragListeners,
    cleanupFileSearch,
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
  }

  const { registerListeners: registerAutoPasteClearListeners, cancelAutoClear } = useLauncherAutoPasteClear({
    route,
    focusSearchInput,
    clearLauncherState,
    eventUnlisteners,
  });

  /** Launcher 挂载时加载默认列表与设置 */
  onMounted(async () => {
    focusSearchInput();
    registerGlobalListeners();
    hideRouteCover();

    // 先挂上事件监听，再放行窗口 show，避免错过 plugin-index-ready / window-shown
    const registerListeners = async () => {
      try {
        const unlistenIndex = await listen('plugin-index-ready', () => {
          void ensureDefaultListReady();
        });
        const unlistenTauriFocus = await listen('tauri://focus', () => {
          if (route.path === '/') {
            focusSearchInput();
          }
        });
        // 窗口重显：恢复标准高度 + 补齐默认列表，避免只剩「最近使用」+ 大片空白
        const unlistenShown = await listen('fasty:window-shown', () => {
          if (route.path === '/') {
            void ensureDefaultListReady();
            void (async () => {
              try {
                await invoke('set_expend_height', { height: STANDARD_HEIGHT });
              }
              catch (e: unknown) {
                logger.debug('launcher', '恢复窗口高度失败（可忽略）', e);
              }
            })();
          }
        });
        eventUnlisteners.push(unlistenIndex, unlistenTauriFocus, unlistenShown);
      }
      catch (e: unknown) {
        logger.debug('launcher', '注册窗口事件监听失败（非 Tauri 环境可忽略）', e);
      }
      await registerAutoPasteClearListeners();
    };
    await registerListeners();

    if (!settingsStore.isLoaded) {
      void settingsStore.loadSettings();
    }
    void recentStore.load();
    if (pluginsStore.plugins.length === 0 && !pluginsStore.isLoading) {
      void pluginsStore.loadPlugins();
    }
    void ensureDefaultListReady();
    clearLauncherState();

    // 窗口 show 信号与数据加载解耦：等浏览器完成首帧合成（2 个 rAF）后再放行，
    // 避免 Rust show 时 WebView 尚未绘制首帧导致白屏闪烁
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
    cancelAutoClear();
    cleanupFileSearch();
    unregisterGlobalListeners();
    eventUnlisteners.forEach(fn => fn());
    cleanupDragListeners();
  });

  /** KeepAlive 从插件返回时揭开遮罩、清空状态、补齐默认列表并重新聚焦 */
  onActivated(() => {
    hideRouteCover();
    clearLauncherState();
    registerGlobalListeners();
    focusSearchInput(false);
    void ensureDefaultListReady();
  });

  /** KeepAlive 进入后台时卸载监听，彻底释放全局按键与焦点控制权 */
  onDeactivated(() => {
    unregisterGlobalListeners();
  });

  return {
    clearLauncherState,
  };
}
