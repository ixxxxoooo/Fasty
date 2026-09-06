// @author ixxxxoooo
//! 内置插件默认列表生成工具测试
import { describe, it, expect } from 'vitest';
import { buildPluginSearchItems } from '../builtinPluginItems';
import type { PluginInfo } from '@/types';

/** 构造测试插件 */
function makePlugin(partial: Partial<PluginInfo>): PluginInfo {
  return {
    id: 'test',
    name: '测试',
    main: 'Test.vue',
    version: '1.0.0',
    author: 'ixxxxoooo',
    description: '测试',
    permissions: [],
    features: [],
    enabled: true,
    installed: true,
    builtin: true,
    ...partial,
  };
}

describe('buildPluginSearchItems', () => {
  it('应只包含内置插件，过滤第三方插件', () => {
    const plugins = [
      makePlugin({ id: 'builtin-a', features: [{ code: 'a', explain: '说明', cmds: ['内置'] }] }),
      makePlugin({ id: 'third-party', builtin: false, features: [{ code: 'b', cmds: ['第三方'] }] }),
    ];
    const items = buildPluginSearchItems(plugins);
    expect(items).toHaveLength(1);
    expect(items[0].plugin_id).toBe('builtin-a');
  });

  it('单 feature 插件 id 为插件 id，多 feature 为 pluginId:code', () => {
    const plugins = [
      makePlugin({ id: 'single', features: [{ code: 'run', cmds: ['运行'] }] }),
      makePlugin({
        id: 'multi',
        features: [{ code: 'a', cmds: ['A'] }, { code: 'b', cmds: ['B'] }],
      }),
    ];
    const items = buildPluginSearchItems(plugins);
    expect(items.find((i) => i.plugin_id === 'single')?.id).toBe('single');
    expect(items.some((i) => i.plugin_id === 'multi' && i.id === 'multi:a')).toBe(true);
    expect(items.some((i) => i.plugin_id === 'multi' && i.id === 'multi:b')).toBe(true);
  });

  it('标题取第一个字符串关键词，回退为 feature.code', () => {
    const plugins = [
      makePlugin({ id: 'kw', features: [{ code: 'run', explain: '说明', cmds: ['计算', '计算器'] }] }),
      makePlugin({
        id: 'no-kw',
        features: [{ code: 'act', cmds: [{ type: 'regex', label: '正则', match: '^x$' }] }],
      }),
    ];
    const items = buildPluginSearchItems(plugins);
    expect(items.find((i) => i.plugin_id === 'kw')?.title).toBe('计算');
    expect(items.find((i) => i.plugin_id === 'no-kw')?.title).toBe('act');
    expect(items.find((i) => i.plugin_id === 'no-kw')?.keywords).toEqual([]);
  });

  it('图标优先 feature.icon，回退插件级 icon', () => {
    const plugins = [
      makePlugin({
        id: 'f',
        icon: 'plugin-icon',
        features: [{ code: 'a', icon: 'feature-icon', cmds: ['A'] }],
      }),
      makePlugin({ id: 'p', icon: 'manifest-icon', features: [{ code: 'b', cmds: ['B'] }] }),
    ];
    const items = buildPluginSearchItems(plugins);
    expect(items.find((i) => i.plugin_id === 'f')?.icon).toBe('feature-icon');
    expect(items.find((i) => i.plugin_id === 'p')?.icon).toBe('manifest-icon');
  });
});