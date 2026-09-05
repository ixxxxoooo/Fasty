// @author ygw
// 插件状态管理 Store
import { defineStore } from 'pinia';
import { ref } from 'vue';
import {
  getPlugins,
  enablePlugin,
  disablePlugin,
  uninstallPlugin,
  reinstallPlugin,
} from '@/services/tauri';
import type { PluginInfo } from '@/types';

export const usePluginsStore = defineStore('plugins', () => {
  const plugins = ref<PluginInfo[]>([]);
  const isLoading = ref(false);
  const isLoaded = ref(false);
  const error = ref<string | null>(null);

  /** 加载插件列表 */
  async function loadPlugins(force = false) {
    if (isLoaded.value && !force) return;
    isLoading.value = true;
    error.value = null;
    try {
      plugins.value = await getPlugins();
      isLoaded.value = true;
    } catch (e) {
      console.error('加载插件列表失败:', e);
      error.value = '加载插件列表失败';
    } finally {
      isLoading.value = false;
    }
  }

  /**
   * 切换插件启用状态
   * @param id 插件 ID
   * @param enabled 是否启用
   */
  async function togglePlugin(id: string, enabled: boolean) {
    error.value = null;
    if (enabled) {
      await enablePlugin(id);
    } else {
      await disablePlugin(id);
    }
    await loadPlugins(true);
  }

  /**
   * 卸载插件
   * @param id 插件 ID
   */
  async function removePlugin(id: string) {
    error.value = null;
    await uninstallPlugin(id);
    await loadPlugins(true);
  }

  /**
   * 重新安装插件
   * @param id 插件 ID
   */
  async function installPlugin(id: string) {
    error.value = null;
    await reinstallPlugin(id);
    await loadPlugins(true);
  }

  return {
    plugins,
    isLoading,
    isLoaded,
    error,
    loadPlugins,
    togglePlugin,
    removePlugin,
    installPlugin,
  };
});