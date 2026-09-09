import type { SearchableCommand } from '../shortcutBinding';
// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { filterCommandsByKeyword, fuzzyScore, resolveBestCommandMatch } from '../shortcutBinding';

const commands: SearchableCommand[] = [
  {
    pluginId: 'json-formatter',
    commandName: 'format',
    title: 'JSON 格式化',
    pluginName: 'JSON',
    keywords: ['json', 'JSON 格式化', 'format'],
  },
  {
    pluginId: 'json-formatter',
    commandName: 'minify',
    title: 'JSON 压缩',
    pluginName: 'JSON',
    keywords: ['json-minify', 'JSON 压缩'],
  },
  {
    pluginId: 'web-launcher',
    commandName: 'baidu',
    title: '百度搜索',
    pluginName: '网页快开',
    keywords: ['bd', '百度搜索', 'baidu'],
  },
  {
    pluginId: 'clipboard-history',
    commandName: 'history',
    title: '剪贴板历史',
    pluginName: '剪贴板',
    keywords: ['剪贴板历史', '剪贴板', '剪切板', '剪切', 'clipboard', '粘贴板'],
  },
];

describe('fuzzyScore', () => {
  it('完全相等应得最高分', () => {
    expect(fuzzyScore('剪贴板', '剪贴板')).toBe(100);
  });

  it('子串包含应高分命中', () => {
    expect(fuzzyScore('json', 'JSON 格式化')).toBeGreaterThanOrEqual(80);
  });

  it('「剪切」应对「剪贴板」模糊命中', () => {
    expect(fuzzyScore('剪切', '剪贴板')).toBeGreaterThan(0);
  });
});

describe('filterCommandsByKeyword', () => {
  it('空关键字应返回空列表', () => {
    expect(filterCommandsByKeyword('  ', commands)).toEqual([]);
  });

  it('应按标题/关键字模糊过滤并按相关度排序', () => {
    const hits = filterCommandsByKeyword('json', commands);
    expect(hits.map(c => c.commandName)).toContain('format');
    expect(hits.map(c => c.commandName)).toContain('minify');
    // format 有精确关键字 json，应排在前面
    expect(hits[0].commandName).toBe('format');
  });

  it('输入「剪切」应匹配剪贴板相关命令', () => {
    const hits = filterCommandsByKeyword('剪切', commands);
    expect(hits.some(c => c.commandName === 'history')).toBe(true);
  });
});

describe('resolveBestCommandMatch', () => {
  it('唯一模糊命中应直接生效', () => {
    const best = resolveBestCommandMatch('clipboard', commands);
    expect(best?.commandName).toBe('history');
  });

  it('多个模糊命中时应采用唯一精确关键字', () => {
    const best = resolveBestCommandMatch('json', commands);
    expect(best?.pluginId).toBe('json-formatter');
    expect(best?.commandName).toBe('format');
  });

  it('精确命中标题时应生效', () => {
    const best = resolveBestCommandMatch('百度搜索', commands);
    expect(best?.commandName).toBe('baidu');
  });

  it('输入「剪切」且仅剪贴板命中时应自动绑定', () => {
    const best = resolveBestCommandMatch('剪切', commands);
    expect(best?.commandName).toBe('history');
  });

  it('歧义模糊命中且无精确项时应返回 null', () => {
    const ambiguous: SearchableCommand[] = [
      {
        pluginId: 'a',
        commandName: 'a1',
        title: 'JSON A',
        pluginName: 'A',
        keywords: ['json-a'],
      },
      {
        pluginId: 'b',
        commandName: 'b1',
        title: 'JSON B',
        pluginName: 'B',
        keywords: ['json-b'],
      },
    ];
    expect(resolveBestCommandMatch('JSON', ambiguous)).toBeNull();
  });

  it('无命中应返回 null', () => {
    expect(resolveBestCommandMatch('zzz', commands)).toBeNull();
  });
});
