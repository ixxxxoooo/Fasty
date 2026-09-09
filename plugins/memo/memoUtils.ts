// @author ixxxxoooo
// 备忘录纯函数工具：Markdown 剥离、标题派生、时间格式化

import type { MemoNote } from './types';

/** 剥离常见 Markdown 标记，得到可读纯文本（供标题派生 / 列表预览） */
export function stripMarkdown(text: string): string {
  let s = text;
  s = s.replace(/^#{1,6}\s+/gm, ''); // ATX 标题
  s = s.replace(/^>\s?/gm, ''); // 引用
  s = s.replace(/^[-*+]\s+/gm, ''); // 无序列表项
  s = s.replace(/^\d+\.\s+/gm, ''); // 有序列表项
  s = s.replace(/\*\*(.+?)\*\*/g, '$1'); // 粗体
  s = s.replace(/\*(.+?)\*/g, '$1'); // 斜体
  s = s.replace(/`(.+?)`/g, '$1'); // 行内代码
  s = s.replace(/\[(.+?)\]\(.*?\)/g, '$1'); // 链接
  s = s.replace(/!\[.*?\]\(.*?\)/g, ''); // 图片
  s = s.replace(/[#*`_~|>]/g, '').trim(); // 兜底剥残留符号
  return s;
}

/** 从正文提取默认标题（自动剥离 Markdown 符号） */
export function deriveTitle(content: string, untitledLabel: string): string {
  const line = content.split('\n').find(l => l.trim());
  const s = line ? stripMarkdown(line) : '';
  return s.slice(0, 40) || untitledLabel;
}

/** 获取列表项展示标题（优先用户输入的标题，其次正文首行摘要，最后兜底"无标题"） */
export function getNoteDisplayTitle(note: MemoNote, untitledLabel: string): string {
  const custom = note.title?.trim();
  if (custom)
    return custom;
  return deriveTitle(note.content, untitledLabel) || untitledLabel;
}

/** 列表项预览（剥离 Markdown 后显示，避免符号干扰） */
export function plainPreview(content: string, noContentLabel: string): string {
  const s = stripMarkdown(content);
  return s || noContentLabel;
}

/** 格式化更新时间 */
export function formatTime(ts: number, locale: string): string {
  const d = new Date(ts);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const dateLocale = locale === 'zh-CN' ? 'zh-CN' : 'en-US';
  if (isToday) {
    return d.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(dateLocale, { month: '2-digit', day: '2-digit' });
}
