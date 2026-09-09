// @author ixxxxoooo
// 小说阅读器：正文清洗、URL 规范化与混淆解码

import { logger } from '@/utils/logger';

/**
 * 规范化书籍与章节的绝对 URL
 * @param url 原始地址（绝对 / 协议相对 / 站内相对）
 * @param baseUrl 站点根地址
 */
export function normalizeUrl(url: string, baseUrl = ''): string {
  const base = baseUrl || 'https://www.biqug.com';
  if (!url)
    return '';
  if (url.startsWith('//'))
    return `https:${url}`;
  if (url.startsWith('http://') || url.startsWith('https://'))
    return url;
  if (url.startsWith('/'))
    return `${base}${url}`;
  return `${base}/${url}`;
}

/**
 * base64 → UTF-8 字符串（兼容浏览器 atob 与 vitest Node 环境）
 * @param b64 base64 文本
 */
export function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64.replace(/\s+/g, ''));
  const bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * 提取并解码站点正文混淆内容（`xxx.gwe('base64')` 形式，纯净 base64 编码段落）
 * 仅返回解码后含中文的片段，过滤页面其它同形噪音脚本
 * @param html 整页 HTML
 */
export function decodeObfuscatedContent(html: string): string | null {
  const re = /\.gwe\(\s*['"]([A-Za-z0-9+/=\s]{6,})['"]\s*\)/g;
  const parts: string[] = [];
  let total = 0;
  for (const match of html.matchAll(re)) {
    try {
      const seg = decodeBase64Utf8(match[1]);
      if (seg && /[\u4E00-\u9FA5]/.test(seg)) {
        parts.push(seg);
        total += seg.length;
      }
    }
    catch (e: unknown) {
      logger.debug('novel-reader', '解码 base64 正文片段失败', e);
    }
  }
  return total > 0 ? parts.join('\n') : null;
}

/**
 * 清洗正文中的 HTML 标签与网站广告推广
 * @param html 含 HTML 标记的正文
 */
export function cleanNovelContent(html: string): string {
  // 1. 去除 script, style
  let text = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');

  // 2. 移除常见的网站防盗链、提示头及特定广告推广标记
  text = text.replace(/<div\s+id=["']content_tip["'][^>]*>[\s\S]*?<\/div>/gi, '');
  text = text.replace(/<div\s+class=["'](?:tip|ad|share|bottom-link|header_logo)["'][^>]*>[\s\S]*?<\/div>/gi, '');

  // 3. 换行标签转为 \n
  text = text.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n');

  // 4. 去除所有剩余 HTML 标签
  text = text.replace(/<[^>]+>/g, '');

  // 5. 解码常见 HTML 实体
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, '\'');

  // 6. 分行规整段落与清洗网站推广垃圾行
  const lines = text.split(/\r?\n/);
  const paragraphs: string[] = [];

  for (const line of lines) {
    let trimmed = line.trim();
    if (!trimmed)
      continue;

    // 过滤网站推广水印、免责声明、网址等
    if (
      /笔趣阁|最新网址|无弹窗|全本小说网|首发网站|请记住本书首发域名|本章完|手机版阅读网址|xbiqug[eu]\.la|biqug\.com/i.test(
        trimmed,
      )
    ) {
      continue;
    }

    // 规范中文首行双全角空格（微信读书典雅排版规范）
    trimmed = trimmed.replace(/^\s+/, '');
    paragraphs.push(trimmed);
  }

  return paragraphs.join('\n\n');
}

/**
 * 提取页面 #content 节点内部原文（legacy 明文本体结构；嵌套 div 场景请走混淆解码）
 * 先剔除 script 与内嵌广告块，避免其内层 </div> 导致非贪婪匹配提前截断
 * @param html 整页 HTML
 */
export function extractContentInner(html: string): string {
  const cleaned = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<div\s+id=["']content_tip["'][^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<div\s+class=["'](?:tip|ad|share|bottom-link|header_logo)["'][^>]*>[\s\S]*?<\/div>/gi, '');
  const match = cleaned.match(/<div\s+id=["']content["'][^>]*>([\s\S]*?)<\/div>/i);
  return match ? match[1] : '';
}

/** 清洗 HTML 片段为纯文本描述（去标签 + 解实体 + 去空白） */
export function htmlToText(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, '\'')
    .replace(/\s+/g, ' ')
    .trim();
}
