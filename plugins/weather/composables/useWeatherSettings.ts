// @author ixxxxoooo
// 天气插件 — 设置管理（温度单位、更新频率、默认城市等）

import type { ComputedRef, Ref } from 'vue';
import type { WeatherSettings } from '../types';
import { computed, ref, watch } from 'vue';
import { fasty } from '@/services/fasty-api';
import { DEFAULT_CITY, POPULAR_CITIES } from '../weatherApi';

export const STORAGE_SETTINGS_KEY = 'fasty-weather-settings-v1';

/** 默认设置 */
function createDefaultSettings(): WeatherSettings {
  return {
    unit: 'c',
    savedCities: [...POPULAR_CITIES.slice(0, 4)],
    currentCityId: DEFAULT_CITY.id,
    autoRefreshInterval: 30,
  };
}

export interface UseWeatherSettingsReturn {
  settings: Ref<WeatherSettings>
  isFahrenheit: ComputedRef<boolean>
  loadSettings: () => Promise<void>
  saveSettings: () => Promise<void>
  toggleUnit: () => void
}

export function useWeatherSettings(): UseWeatherSettingsReturn {
  const settings = ref<WeatherSettings>(createDefaultSettings());

  const isFahrenheit = computed(() => settings.value.unit === 'f');

  /** 加载持久化设置 */
  async function loadSettings(): Promise<void> {
    try {
      const raw = await fasty.db.get(STORAGE_SETTINGS_KEY);
      if (raw) {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        settings.value = { ...settings.value, ...parsed };
        return;
      }
    }
    catch {
      // 降级使用 localStorage
    }

    try {
      const local = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (local) {
        settings.value = { ...settings.value, ...JSON.parse(local) };
      }
    }
    catch {
      // 忽略异常
    }
  }

  /** 保存设置到数据库与 localStorage */
  async function saveSettings(): Promise<void> {
    const json = JSON.stringify(settings.value);
    try {
      await fasty.db.put(STORAGE_SETTINGS_KEY, json);
    }
    catch {
      // 降级写入 localStorage
    }
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, json);
    }
    catch {
      // 忽略异常
    }
  }

  /** 切换温度单位 */
  function toggleUnit(): void {
    settings.value.unit = settings.value.unit === 'c' ? 'f' : 'c';
  }

  watch(
    () => settings.value.unit,
    () => {
      void saveSettings();
    },
  );

  return {
    settings,
    isFahrenheit,
    loadSettings,
    saveSettings,
    toggleUnit,
  };
}
