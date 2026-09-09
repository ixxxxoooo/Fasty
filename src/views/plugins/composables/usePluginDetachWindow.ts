// @author ixxxxoooo
// 分离窗口 — 将插件从主窗口分离到独立 WebviewWindow

import type { ComputedRef } from 'vue';
import type { Router } from 'vue-router';
import type { usePluginsStore } from '@/stores/plugins';
import { computed, ref } from 'vue';
import { formatShortcut } from '@/composables/useKeyboard';
import { logger } from '@/utils/logger';
import {
  detachSizeKey,
  readSavedDetachSize,
  saveDetachSize,
  spawnPluginDetachWindow,
} from '@/utils/spawnPluginDetachWindow';

type PluginsStore = ReturnType<typeof usePluginsStore>;

interface UsePluginDetachWindowOptions {
  pluginId: ComputedRef<string>
  pluginName: ComputedRef<string>
  // eslint-disable-next-line ts/no-explicit-any -- pluginData 为各插件共享的动态存储容器
  pluginData: Record<string, any>
  router: Router
  pluginsStore: PluginsStore
  t: (key: string, params?: Record<string, string>) => string
}

export function usePluginDetachWindow(options: UsePluginDetachWindowOptions) {
  const { pluginId, pluginName, pluginData, router, pluginsStore, t } = options;

  /** 正在打开新窗口 */
  const isOpeningWindow = ref(false);

  /** 分离窗口按钮提示 */
  const detachTitle = computed(() => t('pluginView.detachWindow', { shortcut: formatShortcut('meta+d') }));

  /**
   * 将当前插件从主窗口分离到独立窗口（参考 uTools 交互）
   * 1. 获取主窗口当前位置和大小
   * 2. 在稍微偏移的位置创建独立窗口
   * 3. 隐藏主窗口并切回首页
   */
  async function detachToNewWindow() {
    if (isOpeningWindow.value)
      return;
    isOpeningWindow.value = true;
    try {
      const plugin = pluginsStore.plugins.find(p => p.id === pluginId.value);
      const result = await spawnPluginDetachWindow({
        pluginId: pluginId.value,
        title: pluginName.value,
        plugin: plugin ?? null,
        pluginData,
        hideLauncher: true,
        afterHideLauncher: async () => {
          // 仅切回首页，不清空搜索——避免主窗未及时隐藏时列表被掏空
          if (router.currentRoute.value.path !== '/') {
            await router.replace('/');
          }
        },
      });
      if (!result.ok) {
        logger.warn('pluginView', `分离插件窗口未成功: ${pluginId.value}`);
      }
    }
    catch (e: unknown) {
      logger.error('pluginView', '分离插件窗口异常', e);
    }
    finally {
      isOpeningWindow.value = false;
    }
  }

  return {
    isOpeningWindow,
    detachTitle,
    detachToNewWindow,
    readSavedDetachSize,
    saveDetachSize,
    detachSizeKey,
  };
}
