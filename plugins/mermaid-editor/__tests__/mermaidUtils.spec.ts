// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { extractMermaidCode, looksLikeMermaid, sanitizeAiMermaidReply } from '../mermaidUtils';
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
