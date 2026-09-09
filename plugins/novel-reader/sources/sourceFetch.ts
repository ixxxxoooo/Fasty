// @author ixxxxoooo
// 小说阅读器：书源网络请求、搜索、目录与批量离线下载

import type { Book, BookSource, BookSourceConfig, Chapter, SearchBookResult } from '../types';
import { invoke } from '@tauri-apps/api/core';
import { logger } from '@/utils/logger';
import { saveChapterContent } from '../storage/chapterDb';
import { cleanNovelContent, decodeObfuscatedContent, extractContentInner, normalizeUrl } from './sourceContentUtils';
import { getSourceConfig, registerSourceConfig } from './sourceRegistry';
import {
  detectCatalogDir,
  filterRelevant,
  parseBookIntroAndCover,
  parseLegacySearchHtml,
  parseModernSearchHtml,
  parseTocRows,
  rowsToChapters,
} from './sourceSearchParsers';

const BROWSER_USER_AGENT
  = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

/** 单本目录翻页安全上限（每页约 100 章，即上限约 6000 章） */
const MAX_CATALOG_PAGES = 60;
/** 在线章节加载失败占位文案 */
const CHAPTER_FETCH_FAIL_TEXT = '章节内容加载失败，请检查网络或点击重新加载。';
/** 书源失效提示文案（旧书绑定已下线书源时） */
const SOURCE_EXPIRED_TEXT = '该书源已失效或未启用，请删除本书后重新搜索添加。';

/** 发送 HTTP GET 请求（复用 tauri http_request，鉴权由插件 network 权限把控） */
async function requestPage(cfg: BookSourceConfig, url: string): Promise<string> {
  const res = await invoke<{ status: number, body: string }>('http_request', {
    options: {
      url,
      method: 'GET',
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Referer': `${cfg.baseUrl}/`,
      },
      timeout: 12000,
    },
    pluginId: 'novel-reader',
  });

  return res && res.status === 200 && res.body ? res.body : '';
}

/**
 * 构造搜索请求参数（modern 站 POST urlencoded，legacy 站 GET query）
 * @param cfg 书源配置
 * @param keyword 关键词
 */
function buildSearchRequest(cfg: BookSourceConfig, keyword: string): { url: string, method: string, body?: string } {
  const param = cfg.search.param || 'searchkey';
  const method = cfg.search.method || 'GET';
  if (method === 'POST') {
    return {
      url: cfg.search.url,
      method,
      body: `${encodeURIComponent(param)}=${encodeURIComponent(keyword)}`,
    };
  }
  const separator = cfg.search.url.includes('?') ? '&' : '?';
  return { url: `${cfg.search.url}${separator}${param}=${encodeURIComponent(keyword)}`, method };
}

/**
 * 按书源配置执行搜索请求并返回原始页面 HTML
 * @param cfg 书源配置
 * @param keyword 关键词
 */
async function searchPage(cfg: BookSourceConfig, keyword: string): Promise<string> {
  const { url, method, body } = buildSearchRequest(cfg, keyword);
  const headers: Record<string, string> = {
    'User-Agent': BROWSER_USER_AGENT,
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Referer': `${cfg.baseUrl}/`,
  };
  if (body) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }

  const res = await invoke<{ status: number, body: string }>('http_request', {
    options: {
      url,
      method,
      body,
      headers,
      timeout: 12000,
    },
    pluginId: 'novel-reader',
  });

  return res && res.status === 200 && res.body ? res.body : '';
}

/**
 * 在线搜索第三方书源小说
 * @param sourceId 书源标识
 * @param keyword 搜索关键词
 */
export async function searchOnlineBooks(sourceId: string, keyword: string): Promise<SearchBookResult[]> {
  const trimmed = keyword.trim();
  if (!trimmed)
    return [];
  const cfg = getSourceConfig(sourceId);
  if (!cfg)
    return [];

  try {
    const html = await searchPage(cfg, trimmed);
    if (!html)
      return [];

    const parsed
      = cfg.kind === 'modern' ? parseModernSearchHtml(html, cfg.baseUrl) : parseLegacySearchHtml(html, cfg.baseUrl);
    const relevant = cfg.kind === 'modern' && trimmed.length >= 2 ? filterRelevant(parsed, trimmed) : parsed;

    return relevant.map(r => ({ ...r, sourceId: cfg.id, sourceName: cfg.name }));
  }
  catch (err) {
    logger.error('novel-reader', '在线搜索失败', err);
  }

  return [];
}

/**
 * 拉取 modern 模板完整目录：详情页取简介/封面，再按 /book/{id}/mulu_{n}.html 逐页抓全
 * @param cfg 书源配置
 * @param detailUrl 书籍详情地址
 */
async function fetchModernToc(
  cfg: BookSourceConfig,
  detailUrl: string,
): Promise<{ chapters: Chapter[], description?: string, cover?: string }> {
  const detailHtml = await requestPage(cfg, normalizeUrl(detailUrl, cfg.baseUrl));
  const { description, cover } = parseBookIntroAndCover(detailHtml, cfg.baseUrl);
  const rows: { url: string, title: string }[] = [];
  const seen = new Set<string>();

  const catalogDir = detectCatalogDir(detailHtml, cfg.baseUrl);
  if (catalogDir) {
    for (let page = 1; page <= MAX_CATALOG_PAGES; page++) {
      const pageHtml = await requestPage(cfg, `${catalogDir}mulu_${page}.html`);
      const pageRows = parseTocRows(pageHtml, cfg.baseUrl);
      if (pageRows.length === 0)
        break;
      for (const row of pageRows) {
        if (!seen.has(row.url)) {
          seen.add(row.url);
          rows.push(row);
        }
      }
      if (pageRows.length < 100)
        break;
    }
  }
  else {
    // 无分页目录时退化为详情页内嵌章节
    for (const row of parseTocRows(detailHtml, cfg.baseUrl)) {
      if (!seen.has(row.url)) {
        seen.add(row.url);
        rows.push(row);
      }
    }
  }

  return {
    chapters: rowsToChapters(rows),
    description: description || '暂无图书详细介绍',
    cover,
  };
}

/**
 * 拉取 legacy 模板书籍详情：详情页内嵌目录 + 简介 + 封面
 * @param cfg 书源配置
 * @param detailUrl 书籍详情地址
 */
async function fetchLegacyToc(
  cfg: BookSourceConfig,
  detailUrl: string,
): Promise<{ chapters: Chapter[], description?: string, cover?: string }> {
  const detailHtml = await requestPage(cfg, normalizeUrl(detailUrl, cfg.baseUrl));
  const { description, cover } = parseBookIntroAndCover(detailHtml, cfg.baseUrl);
  const rows = parseTocRows(detailHtml, cfg.baseUrl);

  return {
    chapters: rowsToChapters(rows),
    description: description || '暂无图书详细介绍',
    cover,
  };
}

/**
 * 获取在线书籍详情与完整目录列表
 * @param sourceId 书源标识
 * @param detailUrl 书籍详情地址
 */
export async function fetchOnlineToc(
  sourceId: string,
  detailUrl: string,
): Promise<{ chapters: Chapter[], description?: string, cover?: string }> {
  const cfg = getSourceConfig(sourceId);
  if (!cfg)
    return { chapters: [] };

  try {
    return cfg.kind === 'modern' ? await fetchModernToc(cfg, detailUrl) : await fetchLegacyToc(cfg, detailUrl);
  }
  catch (err) {
    logger.error('novel-reader', '获取在线目录失败', err);
  }

  return { chapters: [] };
}

/**
 * 获取在线章节正文（modern 优先解码 base64 混淆，否则按明文 content 清洗）
 * @param sourceId 书源标识
 * @param chapterUrl 章节地址
 */
export async function fetchOnlineChapter(sourceId: string, chapterUrl: string): Promise<string> {
  const cfg = getSourceConfig(sourceId);
  if (!cfg)
    return SOURCE_EXPIRED_TEXT;

  try {
    const html = await requestPage(cfg, normalizeUrl(chapterUrl, cfg.baseUrl));
    if (!html)
      return CHAPTER_FETCH_FAIL_TEXT;

    // modern 模板：优先从整页解码 gwe('base64') 混淆正文
    if (cfg.kind === 'modern') {
      const decoded = decodeObfuscatedContent(html);
      if (decoded)
        return cleanNovelContent(decoded);
    }

    const inner = extractContentInner(html);
    return inner ? cleanNovelContent(inner) : CHAPTER_FETCH_FAIL_TEXT;
  }
  catch (err) {
    logger.error('novel-reader', '获取在线章节失败', err);
  }

  return CHAPTER_FETCH_FAIL_TEXT;
}

/**
 * 跨所有启用书源统一搜索（错误源自动隔离，结果去重并关键词命中优先）
 * @param keyword 关键词
 * @param sources 启用书源列表
 */
export async function searchBooksAcrossSources(keyword: string, sources?: BookSource[]): Promise<SearchBookResult[]> {
  const trimmed = keyword.trim();
  if (!trimmed)
    return [];

  const list = (sources || []).filter(s => s && s.enabled !== false);
  const grouped = await Promise.all(
    list.map(async (source) => {
      try {
        return (await source.search(trimmed)) || [];
      }
      catch (e: unknown) {
        logger.debug('novel-reader', `书源 ${source.name} 搜索失败`, e);
        return [];
      }
    }),
  );

  const seen = new Set<string>();
  const results: SearchBookResult[] = [];
  for (const item of grouped.flat()) {
    if (!item || !item.title)
      continue;
    const key = `${item.sourceId || ''}:${item.detailUrl || ''}`;
    if (seen.has(key))
      continue;
    seen.add(key);
    results.push(item);
  }

  const kw = trimmed.toLowerCase();
  return results.sort((a, b) => {
    const aHit = (a.title || '').toLowerCase().includes(kw) || (a.author || '').toLowerCase().includes(kw);
    const bHit = (b.title || '').toLowerCase().includes(kw) || (b.author || '').toLowerCase().includes(kw);
    return aHit === bHit ? 0 : aHit ? -1 : 1;
  });
}

/**
 * 根据搜索结果获取书籍完整信息与目录
 * @param item 搜索命中的书籍条目
 * @param sources 启用书源列表（用于定位条目所属书源）
 */
export async function fetchBookDetail(item: SearchBookResult, sources?: BookSource[]): Promise<Book> {
  const src = (sources || []).find(s => s.id === item.sourceId);
  const sourceId = (src?.id || item.sourceId || (sources && sources[0]?.id) || '').toString();
  const toc = src ? await src.getToc(item.detailUrl) : await fetchOnlineToc(sourceId, item.detailUrl);

  return {
    id: `online_${sourceId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: item.title,
    author: item.author || '佚名',
    cover: item.cover || toc.cover,
    description: item.description || toc.description,
    sourceType: 'online',
    sourceId,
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
        content = await fetchOnlineChapter(book.sourceId || '', chap.url);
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

/**
 * 依据声明式配置创建可运行书源实例（自动注册进来源表）
 * @param config 书源配置
 */
export function createSource(config: BookSourceConfig): BookSource {
  registerSourceConfig(config);
  return {
    id: config.id,
    name: config.name,
    baseUrl: config.baseUrl,
    enabled: config.enabled,
    search: keyword => searchOnlineBooks(config.id, keyword),
    getToc: detailUrl => fetchOnlineToc(config.id, detailUrl),
    getContent: chapterUrl => fetchOnlineChapter(config.id, chapterUrl),
  };
}
