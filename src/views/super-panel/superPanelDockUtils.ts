// @author ixxxxoooo
// 超级面板 Dock 工具栏工具函数 — 图标解析与常用工具列表构建

import type { Ref } from 'vue';
import type { ComposerTranslation } from 'vue-i18n';
import type { PluginManifest } from '@/types';
import { computed } from 'vue';
import { getPluginIconComponent } from '@/utils/pluginIcons';
import { KNOWN_TOOLS_META } from './constants';

export interface RenderedQuickTool {
  id: string
  name: string
  iconComponent: ReturnType<typeof getPluginIconComponent>
  action: () => void | Promise<void>
}

/** 解析插件图标组件 */
export function resolvePluginIcon(plugins: PluginManifest[], pluginId?: string, fallbackIcon?: string) {
  if (pluginId) {
    const plugin = plugins.find(p => p.id === pluginId);
    if (plugin?.icon)
      return getPluginIconComponent(plugin.icon);
    if (plugin?.features?.[0]?.icon)
      return getPluginIconComponent(plugin.features[0].icon);
  }
  return getPluginIconComponent(fallbackIcon || 'puzzle');
}

/** 构建常用工具渲染列表 */
export function useRenderedQuickTools(options: {
  configuredToolIds: Ref<string[]>
  plugins: Ref<PluginManifest[]>
  t: ComposerTranslation
  launchQuickTool: (pluginId: string, extraQuery?: Record<string, string>) => Promise<void>
  getPluginExtraQuery: (targetPluginId: string) => Record<string, string> | undefined
}) {
  const { configuredToolIds, plugins, t, launchQuickTool, getPluginExtraQuery } = options;

  return computed(() => {
    return configuredToolIds.value.map((id) => {
      const meta = KNOWN_TOOLS_META[id];
      const plugin = plugins.value.find(p => p.id === id);
      const name = meta?.nameKey ? t(meta.nameKey) : meta?.fallbackName || plugin?.name || id;
      return {
        id,
        name,
        iconComponent: resolvePluginIcon(plugins.value, id, meta?.fallbackIcon),
        action: () => launchQuickTool(id, getPluginExtraQuery(id)),
      };
    });
  });
}
