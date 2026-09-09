// @author ixxxxoooo
/**
 * 法定节假日公共 API 接入模块
 *
 * 作为第三方插件不内置逐年节假日数据表，而是调用公共 API（timor.tech）
 * 按年拉取官方放假安排（含调休补班），并按需缓存。
 */

import type { ApiHolidayItem, HolidayDataMap } from './lunarUtils';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

/** timor.tech 年度节假日接口地址 */
const HOLIDAY_API = 'https://timor.tech/api/holiday/year/';

/**
 * 拉取指定年份的法定节假日数据
 * @param year 公历年
 * @returns 按日期索引的节假日映射；失败返回空对象
 */
export async function fetchHolidayYear(year: number): Promise<HolidayDataMap> {
  try {
    const resp = await fasty.httpRequest({
      url: `${HOLIDAY_API}${year}`,
      method: 'GET',
      timeout: 8000,
    });
    if (resp.status !== 200)
      return {};
    const data = JSON.parse(resp.body) as {
      code?: number
      holiday?: Record<string, ApiHolidayItem>
    };
    if (data.code !== 0 || !data.holiday)
      return {};
    // 统一补全 date 字段（API 部分条目缺失 date）
    const map: HolidayDataMap = {};
    for (const [mmdd, item] of Object.entries(data.holiday)) {
      const date = item.date || `${year}-${mmdd}`;
      map[date] = { ...item, date };
    }
    return map;
  }
  catch (e: unknown) {
    logger.debug('lunar-calendar', '拉取节假日 API 失败，回退内置数据', e);
    return {};
  }
}

/**
 * 将 API 返回的「补班日」条目标记为 holiday=false（timor.tech 已内置该标记）
 * @param item API 条目
 * @returns 归一化后的条目
 */
export function normalizeHolidayItem(item: ApiHolidayItem): ApiHolidayItem {
  return {
    holiday: item.holiday,
    name: item.name ?? '',
    date: item.date,
    after: item.after,
    target: item.target,
  };
}
