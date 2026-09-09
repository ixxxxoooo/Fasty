import type { AiChatData, AiChatSession } from '../aiChatStore';
// @author ixxxxoooo
// AI 助手插件 — 纯逻辑模块测试（会话管理 / 绘画记录 / 标题 / 时间）
import { describe, expect, it } from 'vitest';
import {
  addDrawRecord,
  appendMessage,
  buildTitle,
  createEmptyData,
  createSession,
  deleteSession,
  generateId,
  getActiveSession,
  getSession,
  MAX_MESSAGES_PER_SESSION,
  MAX_TITLE_LENGTH,
  newSession,
  popLastAssistant,
  removeDrawRecord,
  sortedSessions,
  switchSession,
  truncateText,
} from '../aiChatStore';

/** 构造测试数据 */
function makeData(): AiChatData {
  return createEmptyData();
}

describe('aiChatStore — 会话管理', () => {
  it('createEmptyData 返回空结构', () => {
    const d = makeData();
    expect(d.sessions).toEqual([]);
    expect(d.activeSessionId).toBeNull();
    expect(d.drawRecords).toEqual([]);
  });

  it('generateId 生成非空唯一 ID', () => {
    const a = generateId();
    const b = generateId();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThan(4);
  });

  it('newSession 创建并激活会话', () => {
    const d = makeData();
    const s = newSession(d);
    expect(d.sessions.length).toBe(1);
    expect(d.activeSessionId).toBe(s.id);
    expect(getActiveSession(d)).toBe(s);
  });

  it('buildTitle 取首条用户消息并截断', () => {
    const title = buildTitle([
      { role: 'user', content: '你好世界，这是很长的一段对话内容用于测试标题截断功能是否正常', timestamp: 1 },
    ]);
    expect(title.length).toBeLessThanOrEqual(MAX_TITLE_LENGTH + 1);
    expect(title.endsWith('…')).toBe(true);
    expect(buildTitle([{ role: 'user', content: 'hi', timestamp: 1 }])).toBe('hi');
  });

  it('appendMessage 追加消息并自动更新标题与活跃时间', () => {
    const d = makeData();
    const s = newSession(d);
    appendMessage(d, s.id, { role: 'user', content: '什么是 Rust？', timestamp: Date.now() });
    expect(s.title).toBe('什么是 Rust？');
    expect(s.messages.length).toBe(1);
    appendMessage(d, s.id, { role: 'assistant', content: 'Rust 是一门系统编程语言', timestamp: Date.now() });
    expect(s.messages.length).toBe(2);
    expect(s.messages[1].role).toBe('assistant');
  });

  it('appendMessage 超出上限时截断最旧消息', () => {
    const d = makeData();
    const s = newSession(d);
    for (let i = 0; i < MAX_MESSAGES_PER_SESSION + 10; i++) {
      appendMessage(d, s.id, { role: 'user', content: `msg-${i}`, timestamp: i });
    }
    expect(s.messages.length).toBe(MAX_MESSAGES_PER_SESSION);
    const firstKeptIndex = MAX_MESSAGES_PER_SESSION + 10 - MAX_MESSAGES_PER_SESSION;
    expect(s.messages[0].content).toBe(`msg-${firstKeptIndex}`);
  });

  it('switchSession 切换活跃会话', () => {
    const d = makeData();
    const a = newSession(d);
    const b = newSession(d);
    switchSession(d, a.id);
    expect(d.activeSessionId).toBe(a.id);
    switchSession(d, 'nonexistent');
    expect(d.activeSessionId).toBe(a.id);
    void b;
  });

  it('deleteSession 删除会话并在删除活跃会话时回退到最近会话', () => {
    const d = makeData();
    const a = newSession(d);
    const b = newSession(d);
    // 让 a 比 b 更新
    appendMessage(d, a.id, { role: 'user', content: 'x', timestamp: Date.now() });
    deleteSession(d, b.id);
    expect(d.sessions.length).toBe(1);
    expect(d.activeSessionId).toBe(a.id);
    deleteSession(d, a.id);
    expect(d.sessions.length).toBe(0);
    expect(d.activeSessionId).toBeNull();
  });

  it('sortedSessions 按活跃时间倒序', () => {
    const d = makeData();
    const a = newSession(d);
    const b = newSession(d);
    appendMessage(d, a.id, { role: 'user', content: '更新 a', timestamp: Date.now() });
    const sorted = sortedSessions(d);
    expect(sorted[0].id).toBe(a.id);
    void b;
  });

  it('popLastAssistant 移除最后一条 assistant 消息', () => {
    const d = makeData();
    const s = newSession(d);
    appendMessage(d, s.id, { role: 'user', content: 'q', timestamp: Date.now() });
    appendMessage(d, s.id, { role: 'assistant', content: 'a', timestamp: Date.now() });
    const popped = popLastAssistant(d, s.id);
    expect(popped?.content).toBe('a');
    expect(s.messages.length).toBe(1);
    // 最后一条是 user 时不移除
    expect(popLastAssistant(d, s.id)).toBeNull();
  });
});

describe('aiChatStore — 绘画记录', () => {
  it('addDrawRecord 插入到最前', () => {
    const d = makeData();
    addDrawRecord(d, { id: '1', prompt: '猫', path: '/a.png', size: '1024x1024', createdAt: 1 });
    addDrawRecord(d, { id: '2', prompt: '狗', path: '/b.png', size: '1024x1024', createdAt: 2 });
    expect(d.drawRecords[0].id).toBe('2');
  });

  it('removeDrawRecord 删除并返回被删记录', () => {
    const d = makeData();
    addDrawRecord(d, { id: '1', prompt: '猫', path: '/a.png', size: '1024x1024', createdAt: 1 });
    const removed = removeDrawRecord(d, '1');
    expect(removed?.id).toBe('1');
    expect(d.drawRecords).toHaveLength(0);
    expect(removeDrawRecord(d, 'nope')).toBeNull();
  });
});

describe('aiChatStore — 工具函数', () => {
  it('truncateText 截断超长文本', () => {
    expect(truncateText('hello world', 5)).toBe('hello…');
    expect(truncateText('short', 10)).toBe('short');
  });

  it('getSession 返回空或不存在时为 null', () => {
    const d = makeData();
    expect(getSession(d, null)).toBeNull();
    expect(getSession(d, 'x')).toBeNull();
    const s: AiChatSession = createSession('标题');
    d.sessions.push(s);
    expect(getSession(d, s.id)).toBe(s);
  });
});
