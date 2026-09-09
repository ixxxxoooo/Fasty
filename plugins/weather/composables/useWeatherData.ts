// @author ixxxxoooo
// 天气插件 — 天气数据获取、缓存与刷新

import type { Ref } from 'vue';
import type { CityLocation, WeatherData, WeatherSettings } from '../types';
import { ref } from 'vue';
import { logger } from '@/utils/logger';
import { fetchWeatherData } from '../weatherApi';

export const STORAGE_DATA_KEY = 'fasty-weather-data-v1';

export interface UseWeatherDataOptions {
  settings: Ref<WeatherSettings>
  saveSettings: () => Promise<void>
  t: (key: string) => string
}

export interface UseWeatherDataReturn {
  isLoading: Ref<boolean>
  isRefreshing: Ref<boolean>
  errorMsg: Ref<string | null>
  weatherData: Ref<WeatherData | null>
  loadCachedData: () => void
  loadWeather: (city: CityLocation) => Promise<void>
  refreshWeather: () => Promise<void>
}

export function useWeatherData(options: UseWeatherDataOptions): UseWeatherDataReturn {
  const { settings, saveSettings, t } = options;

  const isLoading = ref(true);
  const isRefreshing = ref(false);
  const errorMsg = ref<string | null>(null);
  const weatherData = ref<WeatherData | null>(null);

  /** 读取本地缓存以加速首屏 */
  function loadCachedData(): void {
    try {
      const localCached = localStorage.getItem(STORAGE_DATA_KEY);
      if (localCached) {
        const parsed = JSON.parse(localCached) as WeatherData;
        if (parsed && parsed.city && parsed.current) {
          weatherData.value = parsed;
          isLoading.value = false;
        }
      }
    }
    catch (e: unknown) {
      logger.debug('weather', '读取本地缓存失败', e);
    }
  }

  /** 加载指定城市的天气数据 */
  async function loadWeather(city: CityLocation): Promise<void> {
    isLoading.value = true;
    errorMsg.value = null;

    try {
      const data = await fetchWeatherData(city);
      weatherData.value = data;
      settings.value.currentCityId = city.id;
      void saveSettings();

      try {
        localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(data));
      }
      catch (e: unknown) {
        logger.debug('weather', '缓存天气数据到 localStorage 失败', e);
      }
    }
    catch (e: unknown) {
      logger.warn('weather', '获取天气数据失败', e);
      errorMsg.value = e instanceof Error ? e.message : t('weather.fetchFailed');
    }
    finally {
      isLoading.value = false;
      isRefreshing.value = false;
    }
  }

  /** 手动刷新当前城市天气 */
  async function refreshWeather(): Promise<void> {
    if (isRefreshing.value || !weatherData.value)
      return;
    isRefreshing.value = true;
    await loadWeather(weatherData.value.city);
  }

  return {
    isLoading,
    isRefreshing,
    errorMsg,
    weatherData,
    loadCachedData,
    loadWeather,
    refreshWeather,
  };
}
