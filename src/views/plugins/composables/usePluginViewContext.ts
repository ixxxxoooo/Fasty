// @author ixxxxoooo
// 插件视图上下文 — pluginId、manifest、窗口外壳模式等

import type { RouteLocationNormalizedLoaded } from 'vue-router';
import type { usePluginsStore } from '@/stores/plugins';
import { computed, provide, ref } from 'vue';
import { getPluginComponent } from '@/utils/pluginRegistry';

type PluginsStore = ReturnType<typeof usePluginsStore>;

export function usePluginViewContext(route: RouteLocationNormalizedLoaded, pluginsStore: PluginsStore) {
  /** 插件 ID */
  const pluginId = computed(() => String(route.params.pluginId ?? ''));

  /** 是否为独立窗口（非 launcher 主窗口） */
  const isStandalone = ref(false);

  /** 当前插件 manifest 信息 */
  const currentPlugin = computed(() => pluginsStore.plugins.find(p => p.id === pluginId.value));

  /** 分离窗配置 */
  const detachCfg = computed(() => currentPlugin.value?.pluginSetting?.detach);

  /**
   * 窗口外壳模式（仅分离窗生效）
   * - default：标准标题栏（默认，恢复正常高度）
   * - compact：迷你标题栏（需插件显式声明）
   * - none：无标题栏，插件完全自定义外观
   */
  const chromeMode = computed<'default' | 'compact' | 'none'>(() => {
    if (!isStandalone.value)
      return 'default';
    const mode = detachCfg.value?.chrome;
    if (mode === 'compact' || mode === 'none')
      return mode;
    return 'default';
  });

  /** 是否隐藏整条标题栏 */
  const hideChrome = computed(() => chromeMode.value === 'none');

  /** 是否使用迷你标题栏 */
  const compactChrome = computed(() => chromeMode.value === 'compact');

  provide('isStandalone', isStandalone);
  provide('chromeMode', chromeMode);

  /** 当前插件名称（从 pluginsStore manifest 获取，回退到插件 ID） */
  const pluginName = computed(() => {
    const fromStore = pluginsStore.plugins.find(p => p.id === pluginId.value);
    return fromStore?.name ?? pluginId.value;
  });

  /**
   * 当前插件组件（通过 pluginRegistry 动态加载）
   * 基于 import.meta.glob 扫描 views/tools/，无需手动注册
   */
  const pluginComponent = computed(() => getPluginComponent(pluginId.value));

  return {
    pluginId,
    isStandalone,
    currentPlugin,
    detachCfg,
    chromeMode,
    hideChrome,
    compactChrome,
    pluginName,
    pluginComponent,
  };
}
