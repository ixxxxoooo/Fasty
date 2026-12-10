// @author ixxxxoooo
// 股票盯盘插件 — 行情与搜索数据源（腾讯为主，新浪为备用）

import type { StockItem, SuggestItem } from './types';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import {
  SINA_QUOTE_URL,
  SINA_REFERER,
  SINA_SUGGEST_URL,
  STOCK_REQUEST_TIMEOUT_MS,
  STOCK_SEARCH_MAX_RESULTS,
  TENCENT_QUOTE_URL,
  TENCENT_SUGGEST_URL,
} from './constants';

/** 数据源产出的统一行情（尚未格式化成交量） */
export interface RawQuote {
  code: string
  name: string
  price: number
  change: number
  changePercent: number
  open: number
  high: number
  low: number
  preClose: number
  /** 成交量（手） */
  volumeLots: number
}

export type QuoteSource = 'tencent' | 'sina';

export interface QuoteFetchResult {
  quotes: RawQuote[]
  /** 实际产出数据的数据源（混合时以最后一个为准） */
  source: QuoteSource | null
}

/** 市场标识（1=沪 0=深）转腾讯/新浪通用前缀 */
export function toSymbol(stock: Pick<StockItem, 'code' | 'market'>): string {
  return `${stock.market === 1 ? 'sh' : 'sz'}${stock.code}`;
}

function num(value: string | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** 价格为 0（停牌/未开盘）时用昨收兜底，涨跌归零 */
function finalizeQuote(q: RawQuote): RawQuote {
  if (q.price > 0 || q.preClose <= 0)
    return q;
  return { ...q, price: q.preClose, change: 0, changePercent: 0 };
}

/**
 * 解析腾讯行情文本
 *
 * 每行形如 `v_sh600519="1~名称~600519~现价~昨收~今开~成交量(手)~…~涨跌额(31)~涨跌幅(32)~最高(33)~最低(34)~…";`
 */
export function parseTencentQuotes(text: string): RawQuote[] {
  const result: RawQuote[] = [];
  const reg = /v_\w+="([^"]*)"/g;
  for (const m of text.matchAll(reg)) {
    const f = m[1].split('~');
    if (f.length < 35 || !f[2])
      continue;
    result.push(
      finalizeQuote({
        code: f[2],
        name: f[1] || f[2],
        price: num(f[3]),
        preClose: num(f[4]),
        open: num(f[5]),
        volumeLots: num(f[6]),
        change: num(f[31]),
        changePercent: num(f[32]),
        high: num(f[33]),
        low: num(f[34]),
      }),
    );
  }
  return result;
}

/**
 * 解析新浪行情文本
 *
 * 每行形如 `var hq_str_sh600519="名称,今开,昨收,现价,最高,最低,买一,卖一,成交量(股),…";`
 * 新浪不直接给涨跌，需由现价与昨收计算。
 */
export function parseSinaQuotes(text: string): RawQuote[] {
  const result: RawQuote[] = [];
  const reg = /hq_str_(?:sh|sz)(\d+)="([^"]*)"/g;
  for (const m of text.matchAll(reg)) {
    const f = m[2].split(',');
    if (f.length < 9)
      continue;
    const price = num(f[3]);
    const preClose = num(f[2]);
    const change = price > 0 && preClose > 0 ? price - preClose : 0;
    result.push(
      finalizeQuote({
        code: m[1],
        name: f[0] || m[1],
        open: num(f[1]),
        preClose,
        price,
        high: num(f[4]),
        low: num(f[5]),
        volumeLots: Math.round(num(f[8]) / 100),
        change: Number(change.toFixed(4)),
        changePercent: preClose > 0 ? Number(((change / preClose) * 100).toFixed(2)) : 0,
      }),
    );
  }
  return result;
}

async function requestText(url: string, headers?: Record<string, string>): Promise<string> {
  const resp = await fasty.httpRequest({ url, method: 'GET', headers, timeout: STOCK_REQUEST_TIMEOUT_MS });
  if (resp.status !== 200)
    throw new Error(`HTTP ${resp.status}`);
  return resp.body;
}

/** 腾讯批量行情 */
async function fetchTencent(stocks: StockItem[]): Promise<RawQuote[]> {
  const text = await requestText(`${TENCENT_QUOTE_URL}${stocks.map(toSymbol).join(',')}`);
  return parseTencentQuotes(text);
}

/** 新浪批量行情（需要 Referer） */
async function fetchSina(stocks: StockItem[]): Promise<RawQuote[]> {
  const text = await requestText(`${SINA_QUOTE_URL}${stocks.map(toSymbol).join(',')}`, { Referer: SINA_REFERER });
  return parseSinaQuotes(text);
}

/**
 * 批量获取行情：腾讯为主；失败或缺失的标的由新浪补齐
 */
export async function fetchQuotesWithFallback(stocks: StockItem[]): Promise<QuoteFetchResult> {
  if (stocks.length === 0)
    return { quotes: [], source: null };

  let quotes: RawQuote[] = [];
  let source: QuoteSource | null = null;
  try {
    quotes = await fetchTencent(stocks);
    if (quotes.length > 0)
      source = 'tencent';
  }
  catch (e: unknown) {
    logger.warn('stock-ticker', '腾讯行情获取失败，切换新浪备用源', e);
  }

  const got = new Set(quotes.map(q => q.code));
  const missing = stocks.filter(s => !got.has(s.code));
  if (missing.length === 0)
    return { quotes, source };

  try {
    const backup = await fetchSina(missing);
    if (backup.length > 0) {
      quotes = [...quotes, ...backup];
      source = 'sina';
    }
  }
  catch (e: unknown) {
    logger.error('stock-ticker', '新浪备用行情也获取失败', e);
  }
  return { quotes, source };
}

// ─────────────────────── 搜索 ───────────────────────

/** 腾讯搜索条目类型 → 展示用类型名（仅保留沪深证券） */
const TENCENT_TYPE_LABEL: Record<string, string> = {
  'GP-A': 'A股',
  'GP-B': 'B股',
  'ZS': '指数',
  'ETF': 'ETF',
  'LOF': 'LOF',
  'KCB': '科创板',
};

/** 解析腾讯 smartbox：`v_hint="sh~600519~\u8d35\u5dde~gzmt~GP-A^…"`（含 \uXXXX 转义） */
export function parseTencentSuggest(text: string): SuggestItem[] {
  const m = text.match(/v_hint="([^"]*)"/);
  if (!m || !m[1] || m[1] === 'N')
    return [];
  const decoded = m[1].replace(/\\u([0-9a-f]{4})/gi, (_, h: string) => String.fromCharCode(Number.parseInt(h, 16)));
  const list: SuggestItem[] = [];
  for (const row of decoded.split('^')) {
    const [mkt, code, name, , type] = row.split('~');
    if ((mkt !== 'sh' && mkt !== 'sz') || !code || !name)
      continue;
    list.push({ code, name, market: mkt === 'sh' ? 1 : 0, type: TENCENT_TYPE_LABEL[type] ?? type ?? '' });
  }
  return list;
}

/** 解析新浪 suggest：`var suggestvalue="名称,11,600519,sh600519,…;…";` */
export function parseSinaSuggest(text: string): SuggestItem[] {
  const m = text.match(/suggestvalue="([^"]*)"/);
  if (!m || !m[1])
    return [];
  const list: SuggestItem[] = [];
  for (const row of m[1].split(';')) {
    const f = row.split(',');
    const symbol = f[3] ?? '';
    if (!/^(?:sh|sz)\d{6}$/.test(symbol))
      continue;
    list.push({
      code: f[2],
      name: f[4] || f[0],
      market: symbol.startsWith('sh') ? 1 : 0,
      type: f[1] === '12' ? 'B股' : 'A股',
    });
  }
  return list;
}

/** 搜索股票：腾讯 smartbox 为主，失败或无结果时使用新浪 suggest */
export async function searchStocks(query: string): Promise<SuggestItem[]> {
  const q = query.trim();
  if (!q)
    return [];
  try {
    const list = parseTencentSuggest(await requestText(`${TENCENT_SUGGEST_URL}${encodeURIComponent(q)}`));
    if (list.length > 0)
      return list.slice(0, STOCK_SEARCH_MAX_RESULTS);
  }
  catch (e: unknown) {
    logger.warn('stock-ticker', '腾讯搜索失败，切换新浪备用源', e);
  }
  try {
    const list = parseSinaSuggest(
      await requestText(`${SINA_SUGGEST_URL}${encodeURIComponent(q)}`, { Referer: SINA_REFERER }),
    );
    return list.slice(0, STOCK_SEARCH_MAX_RESULTS);
  }
  catch (e: unknown) {
    logger.error('stock-ticker', '新浪备用搜索也失败', e);
    return [];
  }
}
