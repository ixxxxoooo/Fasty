// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { extractMermaidCode, looksLikeMermaid, sanitizeAiMermaidReply, sanitizeMermaidSvg } from '../mermaidUtils';
import { findTemplate, MERMAID_TEMPLATES } from '../templates';

describe('mermaidUtils', () => {
  it('识别标准 Mermaid 起始关键字', () => {
    expect(looksLikeMermaid('flowchart TD\n  A-->B')).toBe(true);
    expect(looksLikeMermaid('sequenceDiagram\n  A->>B: hi')).toBe(true);
    expect(looksLikeMermaid('hello world')).toBe(false);
  });

  it('识别 markdown fence 中的 Mermaid', () => {
    const fenced = '```mermaid\npie title x\n  "a" : 1\n```';
    expect(looksLikeMermaid(fenced)).toBe(true);
    expect(extractMermaidCode(fenced)).toContain('pie title');
  });

  it('清洗 AI 回复中的 fence', () => {
    const reply = 'Sure:\n```mermaid\ngraph LR\n  A-->B\n```\n';
    expect(sanitizeAiMermaidReply(reply)).toBe('graph LR\n  A-->B');
  });
});

describe('templates', () => {
  it('内置模板覆盖关键图类型', () => {
    const ids = MERMAID_TEMPLATES.map(t => t.id);
    expect(ids).toContain('flowchart');
    expect(ids).toContain('sequence');
    expect(ids).toContain('mindmap');
    expect(ids).toContain('radar');
    expect(ids.length).toBeGreaterThanOrEqual(17);
  });

  it('findTemplate 可按 id 查找', () => {
    expect(findTemplate('gantt')?.code).toContain('gantt');
    expect(findTemplate('nope')).toBeUndefined();
  });
});

describe('sanitizeMermaidSvg', () => {
  it('移除 script 与事件属性，保留图形与 foreignObject 文本', () => {
    const dirty
      = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script>'
        + '<g><rect width="10" height="10" onclick="alert(3)"/>'
        + '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">节点 A</div></foreignObject></g></svg>';
    const clean = sanitizeMermaidSvg(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onload');
    expect(clean).not.toContain('onclick');
    expect(clean).toContain('<rect');
    expect(clean).toContain('节点 A');
  });

  it('移除 javascript: 链接', () => {
    const clean = sanitizeMermaidSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>',
    );
    expect(clean).not.toContain('javascript:');
  });
});
