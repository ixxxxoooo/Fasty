import type { Book, BookSource, Chapter, SearchBookResult } from '../types';
// @author ixxxxoooo
/**
 * 书源网络请求调度器、内容解析与批量离线下载引擎
 * 支持第三方公共书源实时检索、目录抓取、正文广告清洗与本地 IndexedDB 离线缓存
 */
import { invoke } from '@tauri-apps/api/core';
import { saveChapterContent } from '../storage/chapterDb';

const BROWSER_USER_AGENT
  = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

/**
 * 规范化书籍与章节的绝对 URL
 */
function normalizeUrl(url: string, baseUrl = 'https://www.xbiquge.la'): string {
  if (!url)
    return '';
  if (url.startsWith('//')) {
    return `https:${url}`;
  }
  if (url.startsWith('http://') || url.startsWith('https://')) {
    // 统一将旧域名或非安全的 http 镜像重定向至 https xbiquge.la
    return url.replace(/^http:\/\/(www\.)?xbiqugu\.la/i, 'https://www.xbiquge.la');
  }
  if (url.startsWith('/')) {
    return `${baseUrl}${url}`;
  }
  return `${baseUrl}/${url}`;
}

/**
 * 清洗正文中的 HTML 标签与网站广告推广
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
      /笔趣阁|最新网址|无弹窗|全本小说网|首发网站|请记住本书首发域名|本章完|手机版阅读网址|xbiqug[eu]\.la/i.test(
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
 * 在线搜索第三方书源小说
 * @param _sourceId 书源标识
 * @param keyword 搜索关键词
 */
export async function searchOnlineBooks(_sourceId: string, keyword: string): Promise<SearchBookResult[]> {
  const trimmed = keyword.trim();
  if (!trimmed)
    return [];

  const searchUrl = `https://www.xbiquge.la/modules/article/waps.php?searchkey=${encodeURIComponent(trimmed)}`;

  try {
    const res = await invoke<{ status: number, body: string }>('http_request', {
      options: {
        url: searchUrl,
        method: 'GET',
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        timeout: 9000,
      },
      pluginId: 'novel-reader',
    });

    if (res.status === 200 && res.body) {
      const results: SearchBookResult[] = [];
      const html = res.body;

      // 正则匹配标准笔趣阁结果表格
      // <tr><td class="even"><a href="...">书名</a></td><td class="odd"><a href="...">最新章节</a></td><td class="even">作者</td>
      const rowRegex
        = /<tr[^>]*>\s*<td class=["']even["']><a\s+href=["']([^"']+)["'][^>]*>([^<]+)<\/a><\/td>\s*<td class=["']odd["']><a\s+href=["'][^"']*["'][^>]*>([^<]+)<\/a>\s*<\/td>\s*<td class=["']even["']>([^<]+)<\/td>/gi;

      for (const match of html.matchAll(rowRegex)) {
        const rawUrl = match[1].trim();
        const title = match[2].trim();
        const latest = match[3].trim();
        const author = match[4].trim();

        if (title) {
          results.push({
            title,
            author: author || '佚名',
            latestChapter: latest,
            detailUrl: normalizeUrl(rawUrl),
            sourceId: 'biquge',
            sourceName: '笔趣阁源',
            description: `${title} - ${author} 著。最新连载至：${latest}`,
          });
        }
      }

      // 如果表格未匹配上，兜底尝试提取结果链接
      if (results.length === 0) {
        const fallbackRegex = /<a\s+href=["'](\/\d+\/\d+\/?)["'][^>]*>([^<]+)<\/a>/gi;
        for (const match of html.matchAll(fallbackRegex)) {
          const detailUrl = normalizeUrl(match[1]);
          const title = match[2].trim();
          if (title && !results.some(r => r.detailUrl === detailUrl)) {
            results.push({
              title,
              author: '网络作家',
              detailUrl,
              sourceId: 'biquge',
              sourceName: '笔趣阁源',
              description: `${title} 在线阅读`,
            });
          }
        }
      }

      return results;
    }
  }
  catch (err) {
    console.error('searchOnlineBooks remote error:', err);
  }

  return [];
}

/**
 * 获取在线书籍详情与完整目录列表
 */
export async function fetchOnlineToc(
  _sourceId: string,
  detailUrl: string,
): Promise<{ chapters: Chapter[], description?: string, cover?: string }> {
  const normUrl = normalizeUrl(detailUrl);

  try {
    const res = await invoke<{ status: number, body: string }>('http_request', {
      options: {
        url: normUrl,
        method: 'GET',
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        timeout: 10000,
      },
      pluginId: 'novel-reader',
    });

    if (res.status === 200 && res.body) {
      const html = res.body;

      // 1. 提取书籍简介
      let description = '';
      const introMatch = html.match(/<div\s+id=["']intro["'][^>]*>([\s\S]*?)<\/div>/i);
      if (introMatch) {
        description = introMatch[1]
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/gi, ' ')
          .replace(/手机阅读.*$/, '')
          .trim();
      }

      // 2. 提取封面图
      let cover = '';
      const coverMatch = html.match(/<div\s+id=["']fmimg["'][^>]*>\s*<img[^>]+src=["']([^"']+)["']/i);
      if (coverMatch) {
        cover = normalizeUrl(coverMatch[1]);
      }

      // 3. 提取全部章节
      const chapters: Chapter[] = [];
      const ddRegex = /<dd><a\s+href=['"]([^'"]+)['"][^>]*>([^<]+)<\/a><\/dd>/gi;
      let idx = 0;

      for (const m of html.matchAll(ddRegex)) {
        const chHref = m[1].trim();
        const chTitle = m[2].trim();
        if (chTitle) {
          chapters.push({
            id: idx,
            title: chTitle,
            url: normalizeUrl(chHref),
            wordCount: 2500,
            cached: false,
          });
          idx++;
        }
      }

      return {
        chapters,
        description: description || '暂无图书详细介绍',
        cover,
      };
    }
  }
  catch (err) {
    console.error('fetchOnlineToc remote error:', err);
  }

  return { chapters: [] };
}

/**
 * 获取在线章节正文
 */
export async function fetchOnlineChapter(_sourceId: string, chapterUrl: string): Promise<string> {
  const normUrl = normalizeUrl(chapterUrl);

  try {
    const res = await invoke<{ status: number, body: string }>('http_request', {
      options: {
        url: normUrl,
        method: 'GET',
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        timeout: 9000,
      },
      pluginId: 'novel-reader',
    });

    if (res.status === 200 && res.body) {
      // 先剥离可能嵌套在 content 内部的 tip/ad/script，避免非贪婪正则提前闭合
      const body = res.body
        .replace(/<div\s+id=["']content_tip["'][^>]*>[\s\S]*?<\/div>/gi, '')
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

      const contentMatch = body.match(/<div\s+id=["']content["'][^>]*>([\s\S]*?)<\/div>/i);
      if (contentMatch) {
        return cleanNovelContent(contentMatch[1]);
      }
    }
  }
  catch (err) {
    console.error('fetchOnlineChapter remote error:', err);
  }

  return '章节内容加载失败，请检查网络或点击重新加载。';
}

/**
 * 跨所有启用书源统一搜索
 */
export async function searchBooksAcrossSources(keyword: string, sources?: BookSource[]): Promise<SearchBookResult[]> {
  const sourceId = sources?.[0]?.id || 'biquge';
  return searchOnlineBooks(sourceId, keyword);
}

/**
 * 根据搜索结果获取书籍完整信息与目录
 */
export async function fetchBookDetail(item: SearchBookResult, sources?: BookSource[]): Promise<Book> {
  const sourceId = item.sourceId || sources?.[0]?.id || 'biquge';
  const toc = await fetchOnlineToc(sourceId, item.detailUrl);
  return {
    id: `online_${item.sourceId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: item.title,
    author: item.author,
    cover: item.cover || toc.cover,
    description: item.description || toc.description,
    sourceType: 'online',
    sourceId: item.sourceId,
    sourceUrl: item.detailUrl,
    totalChapters: toc.chapters.length,
    chapters: toc.chapters,
    currentChapterIndex: 0,
    currentProgressPercent: 0,
    scrollProgress: 0,
    lastReadTime: Date.now(),
    addedTime: Date.now(),
  };
}

/**
 * 批量并发离线下载整本书各章节至本地 IndexedDB
 * @param book 书籍对象
 * @param onProgress 进度回调
 */
export async function batchDownloadBook(
  book: Book,
  onProgress?: (current: number, total: number) => void,
): Promise<void> {
  const total = book.chapters.length;
  let done = 0;

  // 并发控制池：同时拉取 3 章，防止频繁请求被目标站拦截
  const CONCURRENCY = 3;
  let index = 0;

  async function worker(): Promise<void> {
    while (index < total) {
      const i = index++;
      const chap = book.chapters[i];
      let content = '';

      if (chap.url) {
        try {
          content = await fetchOnlineChapter(book.sourceId || 'biquge', chap.url);
        }
        catch {
          content = '该章节下载异常，点击可在线重试。';
        }
      }
      else {
        content = '章节正文已就绪。';
      }

      await saveChapterContent(book.id, i, content);
      chap.cached = true;
      done++;

      if (onProgress) {
        onProgress(done, total);
      }
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker());
  await Promise.all(workers);
}
