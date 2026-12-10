// @author ixxxxoooo
// 股票盯盘插件 — 分时数据源（腾讯为主，新浪 1 分钟 K 线为备用）

import type { IntradayPoint, IntradaySeries, StockItem } from './types';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import {
  INTRADAY_MORNING_LAST_SLOT,
  INTRADAY_SLOT_COUNT,
  SINA_MINUTE_URL,
  SINA_REFERER,
  STOCK_REQUEST_TIMEOUT_MS,
  TENCENT_MINUTE_URL,
} from './constants';
import { toSymbol } from './stockSources';

/** 上午盘开盘 9:30、下午盘开盘 13:00 对应的“当日分钟数” */
const MORNING_OPEN_MINUTE = 9 * 60 + 30;
const MORNING_CLOSE_MINUTE = 11 * 60 + 30;
const AFTERNOON_OPEN_MINUTE = 13 * 60;
const AFTERNOON_CLOSE_MINUTE = 15 * 60;

/**
 * 把「时:分」换算成分时图槽位（0 = 9:30，120 = 11:30/13:00，240 = 15:00）
 *
 * 中午休市（11:30~13:00）不占横轴；盘前 / 盘后 / 休市时段返回 null。
 */
export function minuteToSlot(hour: number, minute: number): number | null {
  const total = hour * 60 + minute;
  if (total >= MORNING_OPEN_MINUTE && total <= MORNING_CLOSE_MINUTE)
    return total - MORNING_OPEN_MINUTE;
  if (total >= AFTERNOON_OPEN_MINUTE && total <= AFTERNOON_CLOSE_MINUTE)
    return INTRADAY_MORNING_LAST_SLOT + (total - AFTERNOON_OPEN_MINUTE);
  return null;
}

/** 同一槽位只保留最后一个点，并按槽位升序、过滤非法价格 */
function normalizePoints(raw: IntradayPoint[]): IntradayPoint[] {
  const bySlot = new Map<number, number>();
  for (const p of raw) {
    if (p.slot < 0 || p.slot >= INTRADAY_SLOT_COUNT || !Number.isFinite(p.price) || p.price <= 0)
      continue;
    bySlot.set(p.slot, p.price);
  }
  return [...bySlot.entries()].sort((a, b) => a[0] - b[0]).map(([slot, price]) => ({ slot, price }));
}

/**
 * 解析腾讯分时 JSON
 *
 * `data[symbol].data.data` 为 `["0930 1520.00 437 66424000.00", …]`（时分、价格、累计量、累计额）；
 * `data[symbol].data.date` 为交易日。
 */
export function parseTencentMinute(body: string, symbol: string): IntradaySeries | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  }
  catch (e: unknown) {
    logger.debug('stock-ticker', '腾讯分时 JSON 解析失败', e);
    return null;
  }
  const node = (json as { data?: Record<string, { data?: { data?: unknown, date?: unknown } }> })?.data?.[symbol]?.data;
  const rows = node?.data;
  if (!Array.isArray(rows))
    return null;
  const raw: IntradayPoint[] = [];
  for (const row of rows) {
    const [hhmm, price] = String(row).split(' ');
    if (!/^\d{4}$/.test(hhmm ?? ''))
      continue;
    const slot = minuteToSlot(Number(hhmm.slice(0, 2)), Number(hhmm.slice(2)));
    if (slot !== null)
      raw.push({ slot, price: Number(price) });
  }
  const points = normalizePoints(raw);
  return points.length > 0 ? { date: String(node?.date ?? ''), points } : null;
}

/**
 * 解析新浪 1 分钟 K 线（JSONP：`var _x=([{day,close,…},…]);`）
 *
 * 只取最新一个交易日的收盘价；`day` 形如 `2026-12-10 14:54:00`。
 */
export function parseSinaMinute(body: string): IntradaySeries | null {
  const m = body.match(/\((\[[\s\S]*\])\)/);
  if (!m)
    return null;
  let bars: Array<{ day?: string, close?: string }>;
  try {
    bars = JSON.parse(m[1]);
  }
  catch (e: unknown) {
    logger.debug('stock-ticker', '新浪分时 JSON 解析失败', e);
    return null;
  }
  if (!Array.isArray(bars) || bars.length === 0)
    return null;
  const dayOf = (b: { day?: string }): string => (b.day ?? '').slice(0, 10);
  const latest = dayOf(bars[bars.length - 1]);
  const raw: IntradayPoint[] = [];
  for (const bar of bars) {
    if (dayOf(bar) !== latest)
      continue;
    const time = (bar.day ?? '').slice(11, 16).split(':');
    const slot = minuteToSlot(Number(time[0]), Number(time[1]));
    if (slot !== null)
      raw.push({ slot, price: Number(bar.close) });
  }
  const points = normalizePoints(raw);
  return points.length > 0 ? { date: latest.replace(/-/g, ''), points } : null;
}

async function requestText(url: string, headers?: Record<string, string>): Promise<string> {
  const resp = await fasty.httpRequest({ url, method: 'GET', headers, timeout: STOCK_REQUEST_TIMEOUT_MS });
  if (resp.status !== 200)
    throw new Error(`HTTP ${resp.status}`);
  return resp.body;
}

/** 获取单只股票的分时：腾讯优先，失败或为空时回落新浪；都失败返回 null */
export async function fetchIntraday(stock: Pick<StockItem, 'code' | 'market'>): Promise<IntradaySeries | null> {
  const symbol = toSymbol(stock);
  try {
    const series = parseTencentMinute(await requestText(`${TENCENT_MINUTE_URL}${symbol}`), symbol);
    if (series)
      return series;
  }
  catch (e: unknown) {
    logger.warn('stock-ticker', `腾讯分时获取失败（${symbol}），切换新浪备用源`, e);
  }
  try {
    return parseSinaMinute(await requestText(`${SINA_MINUTE_URL}${symbol}`, { Referer: SINA_REFERER }));
  }
  catch (e: unknown) {
    logger.warn('stock-ticker', `新浪分时获取失败（${symbol}）`, e);
    return null;
  }
}
