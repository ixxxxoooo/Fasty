// @author ixxxxoooo
/**
 * 法定节假日数据接入模块（含调休补班）
 *
 * 数据源：开源项目 NateScarlet/holiday-cn（按国务院每年发布的放假安排自动更新），
 * 通过 jsDelivr 等多个静态镜像按年拉取，国内可直连，无需鉴权、无风控。
 * 拉取成功后按年缓存到 localStorage，离线时使用缓存；
 * 仍缺失时由 lunarUtils 回退 tyme4ts 内置数据。
 */

import type { ApiHolidayItem, HolidayDataMap } from './lunarUtils';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

/** holiday-cn 年度数据镜像（按顺序尝试） */
export const HOLIDAY_SOURCES: readonly string[] = [
  'https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master/',
  'https://fastly.jsdelivr.net/gh/NateScarlet/holiday-cn@master/',
  'https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/',
];

/** 请求超时（毫秒） */
const HOLIDAY_TIMEOUT_MS = 8000;
/** 缓存有效期：7 天（节假日安排通常一年发布一次，偶有调整） */
const HOLIDAY_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** 缓存键前缀 */
const HOLIDAY_CACHE_PREFIX = 'fasty-lunar-holiday-v2-';

interface HolidayCnDay {
  name: string
  date: string
  isOffDay: boolean
}

interface HolidayCache {
  savedAt: number
  data: HolidayDataMap
}

/** 将 holiday-cn 的 days 转为按日期索引的映射 */
export function parseHolidayCn(json: unknown): HolidayDataMap {
  const days = (json as { days?: HolidayCnDay[] } | null)?.days;
  const map: HolidayDataMap = {};
  if (!Array.isArray(days))
    return map;
  for (const d of days) {
    if (!d || typeof d.date !== 'string')
      continue;
    const item: ApiHolidayItem = { holiday: d.isOffDay === true, name: d.name, date: d.date };
    map[d.date] = item;
  }
  return map;
}

function readCache(year: number, allowStale: boolean): HolidayDataMap | null {
  try {
    const raw = localStorage.getItem(`${HOLIDAY_CACHE_PREFIX}${year}`);
    if (!raw)
      return null;
    const cache = JSON.parse(raw) as HolidayCache;
    if (!allowStale && Date.now() - cache.savedAt > HOLIDAY_CACHE_TTL_MS)
      return null;
    return cache.data;
  }
  catch (e: unknown) {
    logger.warn('lunar-calendar', '读取节假日缓存失败', e);
    return null;
  }
}

function writeCache(year: number, data: HolidayDataMap): void {
  try {
    const cache: HolidayCache = { savedAt: Date.now(), data };
    localStorage.setItem(`${HOLIDAY_CACHE_PREFIX}${year}`, JSON.stringify(cache));
  }
  catch (e: unknown) {
    logger.warn('lunar-calendar', '写入节假日缓存失败', e);
  }
}

/** 依次尝试各镜像；返回 null 表示全部失败 */
async function fetchFromMirrors(year: number): Promise<HolidayDataMap | null> {
  for (const base of HOLIDAY_SOURCES) {
    try {
      const resp = await fasty.httpRequest({ url: `${base}${year}.json`, method: 'GET', timeout: HOLIDAY_TIMEOUT_MS });
      if (resp.status === 404)
        return {};
      if (resp.status !== 200)
        continue;
      return parseHolidayCn(JSON.parse(resp.body));
    }
    catch (e: unknown) {
      logger.debug('lunar-calendar', `节假日镜像失败 ${base}`, e);
    }
  }
  return null;
}

/**
 * 拉取指定年份的法定节假日数据（缓存优先，失败回退过期缓存）
 * @param year 公历年
 * @returns 按日期索引的节假日映射；失败返回空对象（由内置数据兜底）
 */
export async function fetchHolidayYear(year: number): Promise<HolidayDataMap> {
  const fresh = readCache(year, false);
  if (fresh)
    return fresh;
  const remote = await fetchFromMirrors(year);
  if (remote) {
    if (Object.keys(remote).length > 0)
      writeCache(year, remote);
    return remote;
  }
  logger.warn('lunar-calendar', `节假日数据拉取失败（${year}），使用缓存或内置数据`);
  return readCache(year, true) ?? {};
}
