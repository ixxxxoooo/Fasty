import type { PluginInfo } from '@/types';
// @author ixxxxoooo
// 插件状态管理 Store
import { defineStore } from 'pinia';
import { ref } from 'vue';
import {
  disablePlugin,
  enablePlugin,
  getPlugins,
  installThirdPartyPlugin,
  reinstallPlugin,
  uninstallPlugin,
} from '@/services/tauri';
import { logger } from '@/utils/logger';

export const usePluginsStore = defineStore('plugins', () => {
  const plugins = ref<PluginInfo[]>([]);
  const isLoading = ref(false);
  const isLoaded = ref(false);
  const error = ref<string | null>(null);

  /** 加载插件列表 */
  async function loadPlugins(force = false) {
    if (isLoaded.value && !force)
      return;
    isLoading.value = true;
    error.value = null;
    try {
      plugins.value = await getPlugins();
      isLoaded.value = true;
      logger.info('plugins', `加载插件列表: ${plugins.value.length} 个`);
    }
    catch (e) {
      logger.error('plugins', '加载插件列表失败', e);
      error.value = '加载插件列表失败';
    }
    finally {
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
    logger.info('plugins', `${enabled ? '启用' : '禁用'}插件: ${id}`);
    if (enabled) {
      await enablePlugin(id);
    }
    else {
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

  /**
   * 安装第三方插件
   * @param sourcePath 插件目录路径
   * @returns 安装的插件 ID
   */
  async function installThirdParty(sourcePath: string) {
    error.value = null;
    const id = await installThirdPartyPlugin(sourcePath);
    await loadPlugins(true);
    logger.info('plugins', `安装第三方插件: ${id}`);
    return id;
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
    installThirdParty,
  };
});
