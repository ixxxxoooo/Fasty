// @author ixxxxoooo
import { describe, it, expect } from 'vitest';
import {
  filterCommandsByKeyword,
  resolveBestCommandMatch,
  type SearchableCommand,
} from '../shortcutBinding';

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
    keywords: ['clipboard', '剪贴板历史'],
  },
];

describe('filterCommandsByKeyword', () => {
  it('空关键字应返回空列表', () => {
    expect(filterCommandsByKeyword('  ', commands)).toEqual([]);
  });

  it('应按标题/关键字模糊过滤', () => {
    const hits = filterCommandsByKeyword('json', commands);
    expect(hits.map((c) => c.commandName).sort()).toEqual(['format', 'minify']);
  });
});

describe('resolveBestCommandMatch', () => {
  it('唯一模糊命中应直接生效', () => {
    const best = resolveBestCommandMatch('clipboard', commands);
    expect(best?.commandName).toBe('history');
  });

  it('多个模糊命中时应采用唯一精确关键字', () => {
    // "json" 模糊命中 format + minify，但仅 format 的 cmds 精确等于 json
    const best = resolveBestCommandMatch('json', commands);
    expect(best?.pluginId).toBe('json-formatter');
    expect(best?.commandName).toBe('format');
  });

  it('精确命中标题时应生效', () => {
    const best = resolveBestCommandMatch('百度搜索', commands);
    expect(best?.commandName).toBe('baidu');
  });

  it('歧义模糊命中且无精确项时应返回 null', () => {
    // 人为制造：两个都包含 "JSON" 且都无精确等于输入的关键字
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
