// @author ixxxxoooo
// 剪贴板历史 — 纯函数工具（内容类型判断、路径解析、时间格式化等）

import type { ClipboardCategory, ClipboardEntry } from '@/types';
import { fasty } from '@/services/fasty-api';

/** 判断是否为落盘图片路径条目 */
export function isImageFileEntry(entry: ClipboardEntry): boolean {
  if (entry.content_type !== 'image')
    return false;
  const c = entry.content.trim();
  return c.startsWith('/') && !c.startsWith('data:');
}

/** 判断内容是否为图片（落盘路径 / base64 / URL） */
export function isImageContent(entry: ClipboardEntry): boolean {
  if (entry.content_type === 'image')
    return true;
  const content = entry.content.trim();
  return (
    content.startsWith('data:image/')
    || /^https?:\/\/.+\.(?:png|jpg|jpeg|gif|webp|svg|bmp|ico)(?:\?.*)?$/i.test(content)
  );
}

/** 图片预览 src：路径走 asset 协议，旧 base64 原样使用 */
export function imagePreviewSrc(entry: ClipboardEntry): string {
  const c = entry.content.trim();
  if (c.startsWith('data:image/') || c.startsWith('http'))
    return c;
  if (c.startsWith('/'))
    return fasty.convertFileSrc(c);
  return c;
}

/** 判断内容是否为文件路径（非剪贴板图片） */
export function isFilePath(entry: ClipboardEntry): boolean {
  if (entry.content_type === 'image')
    return false;
  if (entry.content_type === 'file')
    return true;
  const content = entry.content.trim();
  return content.startsWith('/') && !content.includes('\n') && content.length < 500;
}

/** 获取文件名（从路径中提取） */
export function getFileName(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] || path;
}

/** 解析可能为 SQLite UTC 格式的时间串 */
export function parseDate(dateStr: string): Date {
  if (!dateStr)
    return new Date();
  let s = dateStr.trim();
  // 兼容 SQLite 'YYYY-MM-DD HH:mm:ss' 格式，转为 UTC ISO 字符串以准确计算本地时间
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) {
    s = `${s.replace(' ', 'T')}Z`;
  }
  else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) {
    s = `${s}Z`;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? new Date(dateStr) : d;
}

/** 截断长文本 */
export function truncate(text: string, maxLen = 120): string {
  return text.length <= maxLen ? text : `${text.slice(0, maxLen)}...`;
}

/** 格式化时间显示（依赖 i18n） */
export function formatClipboardTime(
  dateStr: string,
  t: (key: string, params?: Record<string, unknown>) => string,
  locale: string,
): string {
  const date = parseDate(dateStr);
  if (Number.isNaN(date.getTime()))
    return dateStr;
  const now = new Date();
  const diff = Math.max(0, now.getTime() - date.getTime());
  if (diff < 60000)
    return t('clipboard.justNow');
  if (diff < 3600000)
    return t('clipboard.minutesAgo', { n: Math.floor(diff / 60000) });
  if (diff < 86400000)
    return t('clipboard.hoursAgo', { n: Math.floor(diff / 3600000) });
  const dateLocale = locale.startsWith('zh') ? 'zh-CN' : 'en-US';
  return date.toLocaleDateString(dateLocale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 内容类型显示标签（依赖 i18n） */
export function contentTypeLabel(type: string, t: (key: string) => string): string {
  const keyMap: Record<string, string> = {
    text: 'clipboard.text',
    image: 'clipboard.image',
    link: 'clipboard.link',
    code: 'clipboard.code',
    file: 'common.file',
  };
  const key = keyMap[type];
  return key ? t(key) : type;
}

/** 剪贴板支持的分类列表（按界面展示顺序） */
export const CLIPBOARD_CATEGORIES: ClipboardCategory[] = ['all', 'text', 'image', 'favorites'];

/** 获取下一个分类（循环往右） */
export function getNextCategory(current: ClipboardCategory): ClipboardCategory {
  const idx = CLIPBOARD_CATEGORIES.indexOf(current);
  if (idx < 0)
    return 'all';
  return CLIPBOARD_CATEGORIES[(idx + 1) % CLIPBOARD_CATEGORIES.length];
}

/** 获取上一个分类（循环往左） */
export function getPrevCategory(current: ClipboardCategory): ClipboardCategory {
  const idx = CLIPBOARD_CATEGORIES.indexOf(current);
  if (idx < 0)
    return 'all';
  return CLIPBOARD_CATEGORIES[(idx - 1 + CLIPBOARD_CATEGORIES.length) % CLIPBOARD_CATEGORIES.length];
}
