// @author ixxxxoooo
// 小说阅读器：搜索结果、目录与详情页 HTML 解析

import type { Chapter, SearchBookResult } from '../types';
import { htmlToText, normalizeUrl } from './sourceContentUtils';

/**
 * 解析 modern 模板搜索结果（`div.item` 结果卡布局）
 * @param html 搜索结果页 HTML
 * @param baseUrl 站点根地址
 */
export function parseModernSearchHtml(html: string, baseUrl: string): SearchBookResult[] {
  const blocks = html.split(/<div\s+class="item">/).slice(1);
  const results: SearchBookResult[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    const dtMatch = block.match(/<dt><a\s+href=["']([^"']+)["'][^>]*>([^<]+)<\/a>/);
    if (!dtMatch)
      continue;

    const detailUrl = normalizeUrl(dtMatch[1].trim(), baseUrl);
    if (seen.has(detailUrl))
      continue;
    seen.add(detailUrl);

    const title = dtMatch[2].trim();
    const authorMatch = block.match(/class=["']btm["'][^>]*>([^<]+)<em/);
    const categoryMatch = block.match(/<em class=["']orange[^"']*["'][^>]*>([^<]+)<\/em>/);
    const descMatch = block.match(/<dd>([\s\S]*?)<\/dd>/);
    const imgMatch = block.match(/<img[^>]+(?:data-original|src)=["']([^"']+)["']/);

    if (title) {
      results.push({
        title,
        author: authorMatch ? authorMatch[1].trim() : '网络作家',
        category: categoryMatch ? categoryMatch[1].trim() : undefined,
        description: descMatch ? htmlToText(descMatch[1]) : `${title} 在线阅读`,
        cover: imgMatch ? normalizeUrl(imgMatch[1], baseUrl) : undefined,
        detailUrl,
        sourceId: '',
        sourceName: '',
      });
    }
  }

  return results;
}

/**
 * 解析 legacy 模板搜索结果（经典 `<tr><td>` 结果表格布局）
 * @param html 搜索结果页 HTML
 * @param baseUrl 站点根地址
 */
export function parseLegacySearchHtml(html: string, baseUrl: string): SearchBookResult[] {
  const results: SearchBookResult[] = [];

  // 标准笔趣阁结果表格：<td class="even"><a>书名</a></td><td class="odd"><a>最新章节</a></td><td class="even">作者</td>
  const rowRegex
    = /<tr[^>]*>\s*<td class=["']even["']><a\s+href=["']([^"']+)["'][^>]*>([^<]+)<\/a><\/td>\s*<td class=["']odd["']><a\s+href=["'][^"']*["'][^>]*>([^<]+)<\/a>\s*<\/td>\s*<td class=["']even["']>([^<]+)<\/td>/gi;

  for (const match of html.matchAll(rowRegex)) {
    const title = match[2].trim();
    if (title) {
      results.push({
        title,
        author: match[4].trim() || '佚名',
        latestChapter: match[3].trim(),
        detailUrl: normalizeUrl(match[1].trim(), baseUrl),
        description: `${title} - ${match[4].trim()} 著。最新连载至：${match[3].trim()}`,
        sourceId: '',
        sourceName: '',
      });
    }
  }

  // 表格未命中时兜底：提取形如 /bookid/chapterid/ 的结果链接
  if (results.length === 0) {
    const fallbackRegex = /<a\s+href=["'](\/\d+\/\d+\/?)["'][^>]*>([^<]+)<\/a>/gi;
    const seen = new Set<string>();
    for (const match of html.matchAll(fallbackRegex)) {
      const detailUrl = normalizeUrl(match[1], baseUrl);
      const title = match[2].trim();
      if (title && !seen.has(detailUrl)) {
        seen.add(detailUrl);
        results.push({
          title,
          author: '网络作家',
          detailUrl,
          description: `${title} 在线阅读`,
          sourceId: '',
          sourceName: '',
        });
      }
    }
  }

  return results;
}

/**
 * 按关键词相关性过滤 modern 结果（优先书名/作者精确含关键字），全空时保留原列表兜底
 * @param results 解析结果
 * @param keyword 搜索关键词
 */
export function filterRelevant(results: SearchBookResult[], keyword: string): SearchBookResult[] {
  const kw = keyword.toLowerCase();
  const matched = results.filter(
    r => (r.title || '').toLowerCase().includes(kw) || (r.author || '').toLowerCase().includes(kw),
  );
  return matched.length > 0 ? matched : results;
}

/**
 * 解析目录页中全部章节行（同时兼容 `<a><dd>章</dd></a>` 与 `<dd><a>章</a></dd>` 两种布局）
 * @param html 目录页 HTML
 * @param baseUrl 站点根地址
 */
export function parseTocRows(html: string, baseUrl: string): { url: string, title: string }[] {
  const rows: { url: string, title: string }[] = [];
  const seen = new Set<string>();

  const wrapRe = /<a\s+href=["']([^"']+\.html)["'][^>]*>\s*<dd>([^<]+)<\/dd>\s*<\/a>/gi;
  for (const match of html.matchAll(wrapRe)) {
    const url = normalizeUrl(match[1].trim(), baseUrl);
    const title = match[2].trim();
    if (title && !seen.has(url)) {
      seen.add(url);
      rows.push({ url, title });
    }
  }

  const legacyRe = /<dd><a\s+href=["']([^"']+\.html)["'][^>]*>([^<]+)<\/a><\/dd>/gi;
  for (const match of html.matchAll(legacyRe)) {
    const url = normalizeUrl(match[1].trim(), baseUrl);
    const title = match[2].trim();
    if (title && !seen.has(url)) {
      seen.add(url);
      rows.push({ url, title });
    }
  }

  return rows;
}

/**
 * 从书籍详情页解析简介与封面（兼容 #intro / #fmimg 与 modern 封面图）
 * @param html 详情页 HTML
 * @param baseUrl 站点根地址
 */
export function parseBookIntroAndCover(html: string, baseUrl: string): { description?: string, cover?: string } {
  let description = '';
  let cover = '';

  const introMatch = html.match(/<div\s+id=["']intro["'][^>]*>([\s\S]*?)<\/div>/i);
  if (introMatch) {
    description = htmlToText(introMatch[1])
      .replace(/手机阅读.*$/, '')
      .trim();
  }

  const fmimgMatch = html.match(/<div\s+id=["']fmimg["'][^>]*>\s*<img[^>]+src=["']([^"']+)["']/i);
  if (fmimgMatch) {
    cover = normalizeUrl(fmimgMatch[1], baseUrl);
  }
  else {
    // modern 模板封面通常为 /img/{bookId}.jpg
    const imgMatch = html.match(/<img[^>]+src=["'](\/img\/\d+\.(?:jpg|png))["']/i);
    if (imgMatch) {
      cover = normalizeUrl(imgMatch[1], baseUrl);
    }
  }

  return { description, cover };
}

/**
 * 从详情页 HTML 探测 modern 分页完整目录根路径（形如 /book/{id}/mulu_{n}.html）
 * @param html 详情页 HTML
 * @param baseUrl 站点根地址
 */
export function detectCatalogDir(html: string, baseUrl: string): string {
  const match = html.match(/href=["']([^"']*?\/book\/\d+\/)mulu_1\.html["']/i);
  return match ? normalizeUrl(match[1], baseUrl) : '';
}

/** 将已解析行转为 Chapter（补 id 与标题） */
export function rowsToChapters(rows: { url: string, title: string }[]): Chapter[] {
  return rows.map((row, idx) => ({
    id: idx,
    title: row.title,
    url: row.url,
    cached: false,
  }));
}
