// @author ixxxxoooo
// 天气插件 — 城市管理（列表、搜索、添加、删除、选中）

import type { Ref } from 'vue';
import type { CityLocation, WeatherSettings } from '../types';
import { ref } from 'vue';
import { logger } from '@/utils/logger';
import { DEFAULT_CITY, detectLocationByIp, searchCities } from '../weatherApi';

export interface UseWeatherCitiesOptions {
  settings: Ref<WeatherSettings>
  loadWeather: (city: CityLocation) => Promise<void>
  saveSettings: () => Promise<void>
}

export interface UseWeatherCitiesReturn {
  searchQuery: Ref<string>
  isSearching: Ref<boolean>
  searchResults: Ref<CityLocation[]>
  showCityDrawer: Ref<boolean>
  onSearchInput: () => void
  selectCity: (city: CityLocation) => Promise<void>
  addFavoriteCity: (city: CityLocation) => Promise<void>
  removeFavoriteCity: (cityId: string | number, event: MouseEvent) => Promise<void>
  resolveInitialCity: () => Promise<CityLocation>
  clearSearch: () => void
  cleanupSearchTimer: () => void
}

export function useWeatherCities(options: UseWeatherCitiesOptions): UseWeatherCitiesReturn {
  const { settings, loadWeather, saveSettings } = options;

  const searchQuery = ref('');
  const isSearching = ref(false);
  const searchResults = ref<CityLocation[]>([]);
  const showCityDrawer = ref(false);

  let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  /** 确定初始加载城市 */
  async function resolveInitialCity(): Promise<CityLocation> {
    let targetCity = settings.value.savedCities.find(c => c.id === settings.value.currentCityId);

    if (!targetCity) {
      try {
        targetCity = await detectLocationByIp();
        if (!settings.value.savedCities.some(c => c.name === targetCity?.name)) {
          settings.value.savedCities.unshift(targetCity);
          settings.value.currentCityId = targetCity.id;
          void saveSettings();
        }
      }
      catch (e: unknown) {
        logger.debug('weather', 'IP 定位失败，使用默认城市', e);
        targetCity = DEFAULT_CITY;
      }
    }

    return targetCity;
  }

  /** 切换所选城市 */
  async function selectCity(city: CityLocation): Promise<void> {
    showCityDrawer.value = false;
    await loadWeather(city);
  }

  /** 添加并切换常用城市 */
  async function addFavoriteCity(city: CityLocation): Promise<void> {
    if (!settings.value.savedCities.some(c => c.name === city.name)) {
      settings.value.savedCities.push(city);
      await saveSettings();
    }
    searchQuery.value = '';
    searchResults.value = [];
    showCityDrawer.value = false;
    await loadWeather(city);
  }

  /** 移除常用城市 */
  async function removeFavoriteCity(cityId: string | number, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    settings.value.savedCities = settings.value.savedCities.filter(c => c.id !== cityId);
    if (settings.value.currentCityId === cityId && settings.value.savedCities.length > 0) {
      await selectCity(settings.value.savedCities[0]);
    }
    else {
      await saveSettings();
    }
  }

  /** 搜索城市防抖处理 */
  function onSearchInput(): void {
    if (searchDebounceTimer)
      clearTimeout(searchDebounceTimer);

    const q = searchQuery.value.trim();
    if (!q) {
      searchResults.value = [];
      isSearching.value = false;
      return;
    }

    isSearching.value = true;
    searchDebounceTimer = setTimeout(async () => {
      try {
        searchResults.value = await searchCities(q);
      }
      catch (e: unknown) {
        logger.warn('weather', '搜索城市失败', e);
        searchResults.value = [];
      }
      finally {
        isSearching.value = false;
      }
    }, 350);
  }

  /** 清空搜索状态 */
  function clearSearch(): void {
    searchQuery.value = '';
    searchResults.value = [];
  }

  /** 清理搜索防抖定时器 */
  function cleanupSearchTimer(): void {
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
  }

  return {
    searchQuery,
    isSearching,
    searchResults,
    showCityDrawer,
    onSearchInput,
    selectCity,
    addFavoriteCity,
    removeFavoriteCity,
    resolveInitialCity,
    clearSearch,
    cleanupSearchTimer,
  };
}
