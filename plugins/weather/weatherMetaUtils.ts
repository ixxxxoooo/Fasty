// @author ixxxxoooo
// 天气插件：WMO 代码、风向、UV、AQI 等元数据解析

import type { AqiLevelKey } from './types';

/** WMO 天气代码元信息 */
export interface WeatherCodeMeta {
  text: string
  icon: string // Lucide 图标名称
  theme: 'sunny' | 'cloudy' | 'overcast' | 'rain' | 'snow' | 'thunder' | 'fog'
}

/**
 * 解析 WMO 天气现象码
 * @param code WMO 天气代码 (0-99)
 * @param isDay 是否为白天
 */
export function getWeatherCodeMeta(code: number, isDay = true): WeatherCodeMeta {
  switch (code) {
    case 0:
      return {
        text: isDay ? '晴朗' : '晴夜',
        icon: isDay ? 'sun' : 'moon',
        theme: 'sunny',
      };
    case 1:
      return {
        text: isDay ? '多云' : '少云',
        icon: isDay ? 'cloud-sun' : 'cloud-moon',
        theme: 'sunny',
      };
    case 2:
      return {
        text: '多云',
        icon: 'cloud',
        theme: 'cloudy',
      };
    case 3:
      return {
        text: '阴天',
        icon: 'cloud',
        theme: 'overcast',
      };
    case 45:
    case 48:
      return {
        text: '大雾',
        icon: 'cloud-fog',
        theme: 'fog',
      };
    case 51:
    case 53:
    case 55:
      return {
        text: '毛毛细雨',
        icon: 'cloud-drizzle',
        theme: 'rain',
      };
    case 56:
    case 57:
      return {
        text: '冻雨',
        icon: 'cloud-drizzle',
        theme: 'rain',
      };
    case 61:
      return {
        text: '小雨',
        icon: 'cloud-rain',
        theme: 'rain',
      };
    case 63:
      return {
        text: '中雨',
        icon: 'cloud-rain',
        theme: 'rain',
      };
    case 65:
      return {
        text: '大雨',
        icon: 'cloud-rain',
        theme: 'rain',
      };
    case 66:
    case 67:
      return {
        text: '强冻雨',
        icon: 'cloud-rain',
        theme: 'rain',
      };
    case 71:
      return {
        text: '小雪',
        icon: 'cloud-snow',
        theme: 'snow',
      };
    case 73:
      return {
        text: '中雪',
        icon: 'cloud-snow',
        theme: 'snow',
      };
    case 75:
      return {
        text: '大雪',
        icon: 'cloud-snow',
        theme: 'snow',
      };
    case 77:
      return {
        text: '雪粒',
        icon: 'cloud-snow',
        theme: 'snow',
      };
    case 80:
      return {
        text: '阵雨',
        icon: 'cloud-rain',
        theme: 'rain',
      };
    case 81:
      return {
        text: '强阵雨',
        icon: 'cloud-rain',
        theme: 'rain',
      };
    case 82:
      return {
        text: '暴雨',
        icon: 'cloud-rain',
        theme: 'rain',
      };
    case 85:
      return {
        text: '阵雪',
        icon: 'cloud-snow',
        theme: 'snow',
      };
    case 86:
      return {
        text: '暴雪',
        icon: 'cloud-snow',
        theme: 'snow',
      };
    case 95:
      return {
        text: '雷阵雨',
        icon: 'cloud-lightning',
        theme: 'thunder',
      };
    case 96:
    case 99:
      return {
        text: '雷暴伴冰雹',
        icon: 'cloud-lightning',
        theme: 'thunder',
      };
    default:
      return {
        text: '多云',
        icon: 'cloud',
        theme: 'cloudy',
      };
  }
}

/**
 * 角度转 8 风向方位描述
 */
export function getWindDirectionText(degrees: number): string {
  const directions = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风'];
  const index = Math.round((degrees % 360) / 45) % 8;
  return directions[index] || '微风';
}

/**
 * 风速 (km/h) 转蒲福风力等级
 */
export function getWindLevelText(kmh: number): string {
  if (kmh < 1)
    return '0 级 (无风)';
  if (kmh <= 5)
    return '1 级 (软风)';
  if (kmh <= 11)
    return '2 级 (轻风)';
  if (kmh <= 19)
    return '3 级 (微风)';
  if (kmh <= 28)
    return '4 级 (和风)';
  if (kmh <= 38)
    return '5 级 (清劲风)';
  if (kmh <= 49)
    return '6 级 (强风)';
  if (kmh <= 61)
    return '7 级 (疾风)';
  if (kmh <= 74)
    return '8 级 (大风)';
  if (kmh <= 88)
    return '9 级 (烈风)';
  return '10+ 级 (狂风)';
}

/**
 * 紫外线指数等级与建议
 */
export function getUvIndexMeta(uv: number): { label: string, desc: string, color: string } {
  if (uv <= 2)
    return { label: '最弱', desc: '无需特殊防护', color: '#10b981' };
  if (uv <= 5)
    return { label: '中等', desc: '外出可涂抹防晒霜', color: '#f59e0b' };
  if (uv <= 7)
    return { label: '较强', desc: '建议遮阳伞与墨镜', color: '#f97316' };
  if (uv <= 10)
    return { label: '极强', desc: '尽量避免中午日晒', color: '#ef4444' };
  return { label: '危险', desc: '尽量待在室内', color: '#8b5cf6' };
}

/**
 * 空气质量等级评估 (基于 US AQI / CN 标准)
 */
export function evaluateAqi(aqiVal: number): { level: AqiLevelKey, text: string, color: string } {
  if (aqiVal <= 50) {
    return { level: 'good', text: '优', color: '#10b981' };
  }
  if (aqiVal <= 100) {
    return { level: 'moderate', text: '良', color: '#eab308' };
  }
  if (aqiVal <= 150) {
    return { level: 'unhealthySensitive', text: '轻度污染', color: '#f97316' };
  }
  if (aqiVal <= 200) {
    return { level: 'unhealthy', text: '中度污染', color: '#ef4444' };
  }
  if (aqiVal <= 300) {
    return { level: 'veryUnhealthy', text: '重度污染', color: '#8b5cf6' };
  }
  return { level: 'hazardous', text: '严重污染', color: '#7f1d1d' };
}

/**
 * 摄氏度转华氏度
 */
export function toFahrenheit(celsius: number): number {
  return Math.round((celsius * 9) / 5 + 32);
}
