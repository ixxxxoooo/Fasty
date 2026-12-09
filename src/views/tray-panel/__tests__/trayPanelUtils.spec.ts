// @author ixxxxoooo
import type { SearchItem } from '@/types';
import { describe, expect, it } from 'vitest';
import { clipPreview, hitPluginId, isPanelHit, pluginAction } from '../trayPanelUtils';

function item(partial: Partial<SearchItem>): SearchItem {
  return {
    id: 'x',
    title: 'x',
    subtitle: '',
    icon: '',
    item_type: 'plugin',
    keywords: [],
    score: 0,
    plugin_id: null,
    ...partial,
  };
}

describe('trayPanelUtils', () => {
  it('pluginAction 构造 plugin: 前缀动作', () => {
    expect(pluginAction('memo')).toBe('plugin:memo');
  });

  it('isPanelHit 仅放行插件与应用', () => {
    expect(isPanelHit(item({ item_type: 'plugin' }))).toBe(true);
    expect(isPanelHit(item({ item_type: 'app' }))).toBe(true);
    expect(isPanelHit(item({ item_type: 'file' }))).toBe(false);
    expect(isPanelHit(item({ item_type: 'setting' }))).toBe(false);
  });

  it('hitPluginId 优先 plugin_id，缺失时回退 id', () => {
    expect(hitPluginId(item({ id: 'a', plugin_id: 'b' }))).toBe('b');
    expect(hitPluginId(item({ id: 'a', plugin_id: null }))).toBe('a');
  });

  it('clipPreview 折叠空白并截断超长文本', () => {
    expect(clipPreview('  a \n  b  ')).toBe('a b');
    const long = 'x'.repeat(100);
    expect(clipPreview(long)).toHaveLength(61);
    expect(clipPreview(long).endsWith('…')).toBe(true);
  });
});
