// @author ixxxxoooo
import type { PluginInfo } from '@/types';
import { describe, expect, it } from 'vitest';
import { buildDefaultItemsFromPlugins } from '../buildDefaultPluginItems';

function makePlugin(partial: Partial<PluginInfo> & Pick<PluginInfo, 'id' | 'name'>): PluginInfo {
  return {
    main: `${partial.id}.vue`,
    version: '1.0.0',
    author: 'ixxxxoooo',
    description: '',
    icon: 'puzzle',
    permissions: [],
    features: [
      {
        code: 'main',
        explain: `${partial.name}说明`,
        icon: 'puzzle',
        cmds: [partial.name, partial.id],
      },
    ],
    enabled: true,
    installed: true,
    builtin: true,
    ...partial,
  };
}

describe('buildDefaultItemsFromPlugins', () => {
  it('仅输出已启用的内置插件，并跳过 mainHide', () => {
    const plugins: PluginInfo[] = [
      makePlugin({ id: 'stock-ticker', name: '股票盯盘' }),
      makePlugin({
        id: 'screenshot',
        name: '截图工具',
        features: [
          {
            code: 'capture',
            explain: '区域截图',
            icon: 'camera',
            cmds: ['截图工具'],
          },
          {
            code: 'area',
            explain: '框选',
            icon: 'camera',
            mainHide: true,
            cmds: ['区域截图'],
          },
        ],
      }),
      makePlugin({ id: 'disabled-tool', name: '已禁用', enabled: false }),
      makePlugin({ id: 'external', name: '外部插件', builtin: false, main: 'index.html' }),
    ];

    const items = buildDefaultItemsFromPlugins(plugins);
    expect(items.map(i => i.id)).toEqual(['stock-ticker', 'screenshot:capture']);
    expect(items[0].title).toBe('股票盯盘');
    expect(items[1].plugin_id).toBe('screenshot');
  });

  it('空列表返回空数组', () => {
    expect(buildDefaultItemsFromPlugins([])).toEqual([]);
  });
});
