// @author ixxxxoooo
/**
 * 统一的 Markdown 渲染 composable —— 所有需要渲染 Markdown 的组件共用此实例，
 * 确保配置一致并通过 DOMPurify 消除 XSS 风险。
 *
 * 用法：
 * ```ts
 * import { renderMarkdown, renderMarkdownInline } from '@/composables/useMarkdown';
 * const html = renderMarkdown(text);
 * ```
 */

import DOMPurify from 'dompurify';
import MarkdownIt from 'markdown-it';

/**
 * 共享 MarkdownIt 实例 —— html 禁用以防止 XSS，链接自动识别
 */
const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true,
  breaks: true,
});

/**
 * DOMPurify 净化配置 —— 允许常见的安全标签和属性
 */
const PURIFY_CONFIG = {
  ALLOWED_TAGS: [
    'p',
    'br',
    'strong',
    'em',
    'b',
    'i',
    'u',
    's',
    'del',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'ul',
    'ol',
    'li',
    'blockquote',
    'pre',
    'code',
    'a',
    'img',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'hr',
    'sup',
    'sub',
    'span',
    'div',
  ],
  ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'class', 'target', 'rel'],
  ALLOW_DATA_ATTR: false,
};

/**
 * 渲染 Markdown 文本为安全的 HTML（块级）
 *
 * @param text 原始 Markdown 文本
 * @returns 经 DOMPurify 净化的 HTML 字符串
 */
export function renderMarkdown(text: string): string {
  if (!text)
    return '';
  const raw = md.render(text);
  return DOMPurify.sanitize(raw, PURIFY_CONFIG) as string;
}

/**
 * 渲染 Markdown 文本为安全的 HTML（行内）
 *
 * @param text 原始 Markdown 文本
 * @returns 经 DOMPurify 净化的 HTML 字符串
 */
export function renderMarkdownInline(text: string): string {
  if (!text)
    return '';
  const raw = md.renderInline(text);
  return DOMPurify.sanitize(raw, PURIFY_CONFIG) as string;
}

/**
 * 获取底层 MarkdownIt 实例（仅在需要自定义插件时使用）
 */
export function getMarkdownIt(): typeof md {
  return md;
}
