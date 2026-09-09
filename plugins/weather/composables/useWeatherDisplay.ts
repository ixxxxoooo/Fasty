// @author ixxxxoooo
// 天气插件 — 展示逻辑（温度格式化、主题、图标映射、日出日落等）

import type { ComputedRef, Ref } from 'vue';
import type { WeatherData, WeatherSettings } from '../types';
import { computed } from 'vue';
import { getUvIndexMeta, getWindLevelText, toFahrenheit } from '../weatherApi';

export interface UseWeatherDisplayOptions {
  weatherData: Ref<WeatherData | null>
  settings: Ref<WeatherSettings>
}

export interface UseWeatherDisplayReturn {
  isFahrenheit: ComputedRef<boolean>
  formatTemp: (celsius: number) => number
  currentTempDisplay: ComputedRef<string | number>
  apparentTempDisplay: ComputedRef<string | number>
  todayDaily: ComputedRef<WeatherData['daily'][number] | null>
  todayMaxDisplay: ComputedRef<string | number>
  todayMinDisplay: ComputedRef<string | number>
  tempExtremeRange: ComputedRef<{ min: number, max: number }>
  getTempBarStyle: (min: number, max: number) => { left: string, width: string }
  themeClass: ComputedRef<string>
  uvMeta: ComputedRef<{ label: string, desc: string, color: string }>
  windLevelDisplay: ComputedRef<string>
}

export function useWeatherDisplay(options: UseWeatherDisplayOptions): UseWeatherDisplayReturn {
  const { weatherData, settings } = options;

  const isFahrenheit = computed(() => settings.value.unit === 'f');

  /** 温度格式化 */
  function formatTemp(celsius: number): number {
    if (isFahrenheit.value)
      return toFahrenheit(celsius);
    return celsius;
  }

  const currentTempDisplay = computed(() => {
    if (!weatherData.value)
      return '--';
    return formatTemp(weatherData.value.current.temperature);
  });

  const apparentTempDisplay = computed(() => {
    if (!weatherData.value)
      return '--';
    return formatTemp(weatherData.value.current.apparentTemperature);
  });

  const todayDaily = computed(() => {
    if (!weatherData.value || weatherData.value.daily.length === 0)
      return null;
    return weatherData.value.daily[0];
  });

  const todayMaxDisplay = computed(() => {
    if (!todayDaily.value)
      return '--';
    return formatTemp(todayDaily.value.tempMax);
  });

  const todayMinDisplay = computed(() => {
    if (!todayDaily.value)
      return '--';
    return formatTemp(todayDaily.value.tempMin);
  });

  /** 7 天最高与最低温度极值（用于计算气温范围柱状条） */
  const tempExtremeRange = computed(() => {
    if (!weatherData.value || weatherData.value.daily.length === 0) {
      return { min: 0, max: 40 };
    }
    let min = 100;
    let max = -100;
    for (const d of weatherData.value.daily) {
      if (d.tempMin < min)
        min = d.tempMin;
      if (d.tempMax > max)
        max = d.tempMax;
    }
    if (min === max)
      max = min + 10;
    return { min, max };
  });

  /** 计算日预报温度柱状条的位置与宽度百分比 */
  function getTempBarStyle(min: number, max: number): { left: string, width: string } {
    const range = tempExtremeRange.value;
    const totalSpan = range.max - range.min || 1;
    const leftPercent = Math.max(0, Math.min(100, ((min - range.min) / totalSpan) * 100));
    const widthPercent = Math.max(8, Math.min(100 - leftPercent, ((max - min) / totalSpan) * 100));
    return {
      left: `${leftPercent}%`,
      width: `${widthPercent}%`,
    };
  }

  /** 天气主题微光氛围类名 */
  const themeClass = computed(() => {
    if (!weatherData.value)
      return 'theme-sunny';
    const cur = weatherData.value.current;
    const code = cur.weatherCode;
    const isDay = cur.isDay;

    if (code === 0)
      return isDay ? 'theme-sunny' : 'theme-night';
    if (code <= 2)
      return isDay ? 'theme-cloudy' : 'theme-night-cloudy';
    if (code === 3)
      return 'theme-overcast';
    if (code === 45 || code === 48)
      return 'theme-fog';
    if (code >= 51 && code <= 67)
      return 'theme-rain';
    if (code >= 71 && code <= 77)
      return 'theme-snow';
    if (code >= 80 && code <= 82)
      return 'theme-rain';
    if (code >= 85 && code <= 86)
      return 'theme-snow';
    if (code >= 95)
      return 'theme-thunder';
    return 'theme-cloudy';
  });

  /** 紫外线指数信息 */
  const uvMeta = computed(() => {
    if (!todayDaily.value)
      return { label: '中等', desc: '', color: '#10b981' };
    return getUvIndexMeta(todayDaily.value.uvIndexMax);
  });

  /** 风力等级信息 */
  const windLevelDisplay = computed(() => {
    if (!weatherData.value)
      return '';
    return getWindLevelText(weatherData.value.current.windSpeed);
  });

  return {
    isFahrenheit,
    formatTemp,
    currentTempDisplay,
    apparentTempDisplay,
    todayDaily,
    todayMaxDisplay,
    todayMinDisplay,
    tempExtremeRange,
    getTempBarStyle,
    themeClass,
    uvMeta,
    windLevelDisplay,
  };
}
