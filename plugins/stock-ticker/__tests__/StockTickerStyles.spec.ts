// @author ixxxxoooo
// 验证插件卸载后仍驻留的 CSS 不会污染宿主列表。
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compileStyle, parse } from 'vue/compiler-sfc';

const COMPONENT_NAMES = [
  'StockTickerManageView',
  'StockTickerMiniView',
  'StockTickerSearchResults',
  'StockTickerWatchlist',
  'StockTickerSettingsPanel',
  'StockTickerManageFooter',
];
const SCOPE_ID = 'data-v-stock-ticker-regression';
const loadedStyles: HTMLStyleElement[] = [];

function loadComponentStyles(name: string): void {
  const filename = resolve('plugins/stock-ticker/components', `${name}.vue`);
  const { descriptor } = parse(readFileSync(filename, 'utf8'));
  const style = document.createElement('style');
  style.textContent = descriptor.styles
    .map((block) => {
      // 同时支持修复前的共享 CSS @import 和 Vue 原生 style src。
      const sourcePath = block.src ?? block.content.match(/@import\s+['"]([^'"]+)['"]/)?.[1];
      const source = sourcePath ? readFileSync(resolve(dirname(filename), sourcePath), 'utf8') : block.content;
      const result = compileStyle({ source, filename, id: SCOPE_ID, scoped: block.scoped });
      expect(result.errors).toEqual([]);
      return result.code;
    })
    .join('\n');
  document.head.append(style);
  loadedStyles.push(style);
}

afterEach(() => {
  loadedStyles.splice(0).forEach(style => style.remove());
  document.body.replaceChildren();
});

describe('股票插件样式隔离', () => {
  it.each(COMPONENT_NAMES)('%s 加载后不应限制主窗口最近使用列表的高度', (name) => {
    const launcherList = document.createElement('div');
    launcherList.className = 'search-results';
    document.body.append(launcherList);
    const originalMaxHeight = getComputedStyle(launcherList).maxHeight;

    loadComponentStyles(name);

    // 股票建议浮层仍须保留高度约束，避免仅删除规则掩盖污染。
    const stockList = document.createElement('div');
    stockList.className = 'search-results';
    stockList.setAttribute(SCOPE_ID, '');
    document.body.append(stockList);
    expect(getComputedStyle(stockList).maxHeight).toBe('240px');
    stockList.remove();

    // 股票界面卸载、主窗口再次显示；已加载的 CSS 仍驻留文档。
    expect(getComputedStyle(launcherList).maxHeight).toBe(originalMaxHeight);
    expect(getComputedStyle(launcherList).boxShadow).toBe('');
  });
});
