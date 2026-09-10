// @author ixxxxoooo
/**
 * 将插件 manifest 转为 Launcher 默认列表 SearchItem
 * 与后端 search_engine::plugin_manifest_to_items 规则对齐，供前端兜底
 */

import type { FeatureCmd, PluginInfo, SearchItem } from '@/types';

/** 从 cmds 提取关键词字符串 */
function extractKeywords(cmds: FeatureCmd[]): string[] {
  const keywords: string[] = [];
  for (const cmd of cmds) {
    if (typeof cmd === 'string' && cmd.trim()) {
      keywords.push(cmd);
    }
  }
  return keywords;
}

/**
 * 从已加载的插件列表构建默认搜索项（仅内置且已启用）
 * 当 get_default_plugin_items IPC 返回空时作为前端兜底，避免主窗只剩最近使用+大片空白
 */
export function buildDefaultItemsFromPlugins(plugins: PluginInfo[]): SearchItem[] {
  const items: SearchItem[] = [];
  for (const plugin of plugins) {
    if (!plugin.enabled || !plugin.installed)
      continue;
    // builtin 字段或 main 以 .vue 结尾均视为内置（与后端 is_builtin 对齐）
    const isBuiltin = plugin.builtin === true || (typeof plugin.main === 'string' && plugin.main.endsWith('.vue'));
    if (!isBuiltin)
      continue;
    if (!plugin.features?.length)
      continue;

    for (const feature of plugin.features) {
      // mainHide 命令不出现在默认列表（与搜索激活后直接隐藏主窗的行为一致）
      if (feature.mainHide)
        continue;

      const keywords = extractKeywords(feature.cmds ?? []);
      // 插件名 / ID 纳入关键词，与后端一致
      if (plugin.name && !keywords.some(k => k.toLowerCase() === plugin.name.toLowerCase())) {
        keywords.push(plugin.name);
      }
      if (plugin.id && !keywords.some(k => k.toLowerCase() === plugin.id.toLowerCase())) {
        keywords.push(plugin.id);
      }

      const title = keywords[0] || feature.code || plugin.name || plugin.id;
      const itemId = plugin.features.length === 1 ? plugin.id : `${plugin.id}:${feature.code}`;
      const icon = feature.icon || plugin.icon || 'puzzle';

      items.push({
        id: itemId,
        title,
        subtitle: feature.explain || plugin.description || '',
        icon,
        item_type: 'plugin',
        keywords,
        score: 0,
        plugin_id: plugin.id,
      });
    }
  }
  return items;
}
