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

  /** 加载插件列表 */
  async function loadPlugins() {
    isLoading.value = true;
    try {
      plugins.value = await getPlugins();
    } catch (e) {
      console.error('加载插件列表失败:', e);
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
    if (enabled) {
      await enablePlugin(id);
    } else {
      await disablePlugin(id);
    }
    await loadPlugins();
  }

  /**
   * 卸载插件
   * @param id 插件 ID
   */
  async function removePlugin(id: string) {
    await uninstallPlugin(id);
    await loadPlugins();
  }

  /**
   * 重新安装插件
   * @param id 插件 ID
   */
  async function installPlugin(id: string) {
    await reinstallPlugin(id);
    await loadPlugins();
  }

  return { plugins, isLoading, loadPlugins, togglePlugin, removePlugin, installPlugin };
});
