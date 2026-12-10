// @author ixxxxoooo
// 天气插件：常量与城市列表

import type { CityLocation } from './types';

/** 热门国内推荐城市列表 */
export const POPULAR_CITIES: CityLocation[] = [
  { id: 'beijing', name: '北京', admin1: '北京', country: '中国', latitude: 39.9042, longitude: 116.4074 },
  { id: 'shanghai', name: '上海', admin1: '上海', country: '中国', latitude: 31.2304, longitude: 121.4737 },
  { id: 'guangzhou', name: '广州', admin1: '广东', country: '中国', latitude: 23.1291, longitude: 113.2644 },
  { id: 'shenzhen', name: '深圳', admin1: '广东', country: '中国', latitude: 22.5431, longitude: 114.0579 },
  { id: 'hangzhou', name: '杭州', admin1: '浙江', country: '中国', latitude: 30.2937, longitude: 120.1614 },
  { id: 'chengdu', name: '成都', admin1: '四川', country: '中国', latitude: 30.6586, longitude: 104.0648 },
  { id: 'wuhan', name: '武汉', admin1: '湖北', country: '中国', latitude: 30.5851, longitude: 114.2662 },
  { id: 'chongqing', name: '重庆', admin1: '重庆', country: '中国', latitude: 29.563, longitude: 106.5516 },
  { id: 'nanjing', name: '南京', admin1: '江苏', country: '中国', latitude: 32.0603, longitude: 118.7969 },
  { id: 'xian', name: '西安', admin1: '陕西', country: '中国', latitude: 34.3416, longitude: 108.9398 },
];

/** 默认保底城市：北京 */
export const DEFAULT_CITY: CityLocation = POPULAR_CITIES[0];

/** 天气氛围主题 → 主视觉渐变色相（对应原型 .wx-hero 的 --h） */
export const WEATHER_THEME_HUE: Record<string, number> = {
  'theme-sunny': 212,
  'theme-cloudy': 225,
  'theme-overcast': 220,
  'theme-rain': 240,
  'theme-snow': 200,
  'theme-thunder': 265,
  'theme-fog': 210,
  'theme-night': 245,
  'theme-night-cloudy': 250,
};

/** 未匹配主题时的默认色相 */
export const DEFAULT_WEATHER_HUE = 225;
