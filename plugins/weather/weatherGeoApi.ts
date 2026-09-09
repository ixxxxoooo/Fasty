// @author ixxxxoooo
// 天气插件：IP 定位与城市搜索

import type { CityLocation } from './types';
import { logger } from '@/utils/logger';
import { DEFAULT_CITY, POPULAR_CITIES } from './weatherConstants';
import { sendRequest } from './weatherFetchApi';

interface IpApiResponse {
  status: string;
  city?: string;
  regionName?: string;
  region?: string;
  country?: string;
  lat: number;
  lon: number;
}

/**
 * 根据公网 IP 自动侦测所在城市与经纬度
 */
export async function detectLocationByIp(): Promise<CityLocation> {
  try {
    const data = (await sendRequest('http://ip-api.com/json/?lang=zh-CN')) as unknown as IpApiResponse;
    if (data && data.status === 'success' && data.city) {
      return {
        id: `ip-${data.city}`,
        name: data.city,
        admin1: data.regionName || data.region || '',
        country: data.country || '中国',
        latitude: Number(data.lat),
        longitude: Number(data.lon),
        isCurrent: true,
      };
    }
  } catch (e: unknown) {
    logger.debug('weather', 'IP 定位请求失败，使用默认城市', e);
  }
  return { ...DEFAULT_CITY, isCurrent: true };
}

/**
 * 模糊搜索城市列表（支持中文汉字与拼音）
 */
export async function searchCities(query: string): Promise<CityLocation[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=zh&format=json`;
  try {
    const data = await sendRequest(url);
    if (data && Array.isArray(data.results)) {
      return data.results.map(
        (item: {
          id?: number | string;
          name: string;
          admin1?: string;
          admin2?: string;
          country?: string;
          latitude: number;
          longitude: number;
        }) => ({
          id: item.id?.toString() || `${item.name}-${item.latitude}`,
          name: item.name,
          admin1: item.admin1 || item.admin2 || '',
          country: item.country || '',
          latitude: item.latitude,
          longitude: item.longitude,
        }),
      );
    }
  } catch (e: unknown) {
    logger.debug('weather', '城市搜索 API 失败，使用本地常用城市过滤', e);
    return POPULAR_CITIES.filter((c) => c.name.includes(q) || (c.admin1 && c.admin1.includes(q)));
  }
  return [];
}
