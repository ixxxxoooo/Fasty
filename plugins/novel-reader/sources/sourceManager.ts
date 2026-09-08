// @author ixxxxoooo
/**
 * 书源网络请求调度器、内容解析与批量离线下载引擎
 * 支持第三方公共书源实时检索、目录抓取、正文广告清洗与本地 IndexedDB 离线缓存
 *
 * 解析器按站点模板类型（BookSourceKind）分派，同时兼容两代笔趣阁模板：
 * - legacy：经典表格结果 + waps.php 搜索 + 明文字符正文（旧镜像）
 * - modern：div.item 结果卡 + /search.html POST + /book/{id}/mulu_{n}.html 分页目录
 *           + 正文经 `xxx.gwe('base64')` 混淆后由 document.writeln 输出（新镜像）
 *
 * 新增 / 切换镜像书源：在 builtinSources.ts 声明一条 BookSourceConfig 即可，
 * 无需重复实现解析器；同模板更换域名只需改 baseUrl。
 */
import type { Book, BookSource, BookSourceConfig, Chapter, SearchBookResult } from '../types';
import { invoke } from '@tauri-apps/api/core';
import { saveChapterContent } from '../storage/chapterDb';

const BROWSER_USER_AGENT
  = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

/** 单本目录翻页安全上限（每页约 100 章，即上限约 6000 章） */
const MAX_CATALOG_PAGES = 60;
/** 在线章节加载失败占位文案 */
const CHAPTER_FETCH_FAIL_TEXT = '章节内容加载失败，请检查网络或点击重新加载。';
/** 书源失效提示文案（旧书绑定已下线书源时） */
const SOURCE_EXPIRED_TEXT = '该书源已失效或未启用，请删除本书后重新搜索添加。';

/** 已注册书源配置注册表：sourceId -> config */
const sourceRegistry = new Map<string, BookSourceConfig>();

/**
 * 注册书源配置（幂等，重复注册以最新为准）
 * @param config 书源配置
 */
export function registerSourceConfig(config: BookSourceConfig): void {
  sourceRegistry.set(config.id, { ...config, search: { param: 'searchkey', ...config.search } });
}

/**
 * 依据书源 ID 获取注册的书源配置
 * @param sourceId 书源 ID
 */
export function getSourceConfig(sourceId: string): BookSourceConfig | undefined {
  return sourceRegistry.get(sourceId);
}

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
    catch {
      // 非标准 base64 片段直接忽略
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
function htmlToText(html: string): string {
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
function filterRelevant(results: SearchBookResult[], keyword: string): SearchBookResult[] {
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
function rowsToChapters(rows: { url: string, title: string }[]): Chapter[] {
  return rows.map((row, idx) => ({
    id: idx,
    title: row.title,
    url: row.url,
    cached: false,
  }));
}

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
    console.error('searchOnlineBooks remote error:', err);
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
    console.error('fetchOnlineToc remote error:', err);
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
    console.error('fetchOnlineChapter remote error:', err);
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
      catch {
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
