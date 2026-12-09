// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { separateThinkingAndContent } from '../utils/thinkingParser';

describe('separateThinkingAndContent', () => {
  it('无思考标签时原样返回正文', () => {
    expect(separateThinkingAndContent('你好')).toEqual({ content: '你好', reasoning: '' });
  });

  it('完整标签：拆出思考与正文', () => {
    const r = separateThinkingAndContent('前言<think> 先分析 </think>结论');
    expect(r.reasoning).toBe('先分析');
    expect(r.content).toBe('前言结论');
  });

  it('流式中途（缺少结束标签）：思考内容取标签之后全部', () => {
    const r = separateThinkingAndContent('答案<think>正在推理');
    expect(r.reasoning).toBe('正在推理');
    expect(r.content).toBe('答案');
  });
});
