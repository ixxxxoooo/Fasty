// @author ixxxxoooo
// 内置插件默认列表生成工具 — 供 Launcher 空查询时展示
import type { PluginInfo, SearchItem } from '@/types';

/**
 * 将内置插件列表转换为 Launcher 搜索项列表
 *
 * 索引规则与 Rust 端 `search_engine::register_plugin` 保持一致：
 * - 仅保留 builtin 插件
 * - 每个 feature 生成一条 SearchItem
 * - 单 feature 插件 id 为插件 id，多 feature 插件 id 为 "pluginId:code"
 * - 标题取第一个字符串关键词，回退为 feature.code
 * - 副标题为 feature.explain
 * - 图标优先 feature.icon，回退为插件级 icon
 *
 * @param plugins 插件列表（含 builtin 标志）
 * @returns 仅内置插件的搜索项列表
 */
export function buildPluginSearchItems(plugins: PluginInfo[]): SearchItem[] {
  const items: SearchItem[] = [];
  for (const plugin of plugins) {
    if (!plugin.builtin) continue;
    const multiFeature = plugin.features.length > 1;
    for (const feature of plugin.features) {
      const keywords: string[] = [];
      for (const cmd of feature.cmds) {
        if (typeof cmd === 'string') keywords.push(cmd);
      }
      items.push({
        id: multiFeature ? `${plugin.id}:${feature.code}` : plugin.id,
        title: keywords[0] ?? feature.code,
        subtitle: feature.explain ?? '',
        icon: feature.icon || plugin.icon || '',
        item_type: 'plugin',
        keywords,
        score: 0,
        plugin_id: plugin.id,
      });
    }
  }
  return items;
}