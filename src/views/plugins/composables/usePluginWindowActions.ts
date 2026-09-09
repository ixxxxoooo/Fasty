// @author ixxxxoooo
// 插件窗口操作 — 钉住、关闭、返回与后台/停止运行

import type { ComputedRef, Ref } from 'vue';
import type { Router } from 'vue-router';
import type { usePluginRuntimeSettings } from '@/composables/usePluginRuntimeSettings';
import { emit } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { ref } from 'vue';
import { clearPermissionCache } from '@/services/fasty-api';
import { hideWindow, stopBackgroundTasks } from '@/services/tauri';
import { logger } from '@/utils/logger';

type RtSettings = ReturnType<typeof usePluginRuntimeSettings>;

interface UsePluginWindowActionsOptions {
  pluginId: ComputedRef<string>
  // eslint-disable-next-line ts/no-explicit-any -- pluginData 为各插件共享的动态存储容器
  pluginData: Record<string, any>
  isStandalone: Ref<boolean>
  router: Router
  rtSettings: RtSettings
}

export function usePluginWindowActions(options: UsePluginWindowActionsOptions) {
  const { pluginId, pluginData, isStandalone, router, rtSettings } = options;

  /** 是否已钉住（置顶） */
  const isPinned = ref(false);

  /** 返回 Launcher（仅主窗口有效） */
  function goBack() {
    if (!isStandalone.value) {
      router.push('/');
    }
  }

  /** 关闭独立窗口 */
  async function closeWindow() {
    try {
      const win = getCurrentWebviewWindow();
      await win.destroy();
    }
    catch (e: unknown) {
      logger.debug('pluginView', '关闭独立窗口失败', e);
    }
  }

  /** 切换钉住状态（always on top） */
  async function togglePin() {
    try {
      const win = getCurrentWebviewWindow();
      isPinned.value = !isPinned.value;
      await win.setAlwaysOnTop(isPinned.value);
    }
    catch (e: unknown) {
      logger.debug('pluginView', '切换钉住状态失败', e);
    }
  }

  /**
   * 退出到后台 — 隐藏插件但保持后台任务运行
   * 如果 exitKill 设置为 true，同时停止后台任务
   */
  async function exitToBackground() {
    const id = pluginId.value;
    logger.info('pluginView', `退出到后台: ${id}, exitKill=${rtSettings.exitKill.value}`);

    // 触发退出事件
    void emit('plugin-out', { pluginId: id });

    // 根据设置决定是否停止后台任务
    if (rtSettings.exitKill.value) {
      try {
        await stopBackgroundTasks(id);
      }
      catch (e) {
        logger.warn('pluginView', `停止后台任务失败: ${id}`, e);
      }
    }

    // 独立窗口：隐藏窗口；主窗口：返回首页 + 隐藏
    if (isStandalone.value) {
      try {
        const win = getCurrentWebviewWindow();
        await win.hide();
      }
      catch (e: unknown) {
        logger.debug('pluginView', '隐藏窗口失败（非 Tauri 环境可忽略）', e);
      }
    }
    else {
      await router.replace('/');
      await hideWindow();
    }
  }

  /**
   * 结束运行 — 彻底停止插件运行并清理资源
   */
  async function stopRunning() {
    const id = pluginId.value;
    logger.info('pluginView', `结束运行: ${id}`);

    // 1. 停止后台任务
    try {
      await stopBackgroundTasks(id);
    }
    catch (e) {
      logger.warn('pluginView', `停止后台任务失败: ${id}`, e);
    }

    // 2. 清理 pluginData
    Object.keys(pluginData).forEach(key => delete pluginData[key]);

    // 3. 触发退出事件
    void emit('plugin-out', { pluginId: id });
    clearPermissionCache(id);

    // 4. 关闭/返回
    if (isStandalone.value) {
      try {
        const win = getCurrentWebviewWindow();
        await win.destroy();
      }
      catch (e: unknown) {
        logger.debug('pluginView', '销毁窗口失败', e);
      }
    }
    else {
      await router.replace('/');
      await hideWindow();
    }
  }

  return {
    isPinned,
    goBack,
    closeWindow,
    togglePin,
    exitToBackground,
    stopRunning,
  };
}
