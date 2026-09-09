// @author ixxxxoooo
// ! 插件组件注册表冒烟测试
import { describe, expect, it } from 'vitest';
import { getPluginComponent, getRegisteredPluginIds, hasPluginComponent } from '../pluginRegistry';

describe('pluginRegistry', () => {
  it('应能解析常见插件 ID', () => {
    expect(hasPluginComponent('json-formatter')).toBe(true);
    expect(hasPluginComponent('stock-ticker')).toBe(true);
    expect(hasPluginComponent('calc-pad')).toBe(true);
    expect(hasPluginComponent('ocr')).toBe(true);
    expect(hasPluginComponent('nonexistent-plugin-xyz')).toBe(false);
  });

  it('getPluginComponent 对已知插件返回组件', () => {
    expect(getPluginComponent('json-formatter')).not.toBeNull();
    expect(getPluginComponent('calc-pad')).not.toBeNull();
    expect(getPluginComponent('ocr')).not.toBeNull();
    expect(getPluginComponent('missing')).toBeNull();
  });

  it('注册列表非空且不含 ScreenshotEditor', () => {
    const ids = getRegisteredPluginIds();
    expect(ids.length).toBeGreaterThan(10);
    expect(ids).not.toContain('screenshot-editor');
  });
});
