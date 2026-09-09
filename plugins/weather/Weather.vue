<!-- @author ixxxxoooo -->
<!-- 天气预报插件 — 接入 Open-Meteo 与 IP 本地化免费气象接口，macOS 原生磨砂质感，24小时与7天预报，完全适配 Fasty 统一设计语言 -->
<script setup lang="ts">
import type { CityLocation, WeatherData, WeatherSettings } from './types';
import {
  ChevronRight,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Gauge,
  Loader2,
  MapPin,
  Moon,
  Plus,
  RotateCw,
  Search,
  Sun,
  Sunrise,
  Sunset,
  Trash2,
  Wind,
  X,
} from 'lucide-vue-next';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import {
  DEFAULT_CITY,
  detectLocationByIp,
  fetchWeatherData,
  getUvIndexMeta,
  getWindLevelText,
  POPULAR_CITIES,
  searchCities,
  toFahrenheit,
} from './weatherApi';

const { t } = useI18n();

const STORAGE_DATA_KEY = 'fasty-weather-data-v1';
const STORAGE_SETTINGS_KEY = 'fasty-weather-settings-v1';

// ─────────────────────── 状态定义 ───────────────────────
const isLoading = ref(true);
const isRefreshing = ref(false);
const errorMsg = ref<string | null>(null);
const weatherData = ref<WeatherData | null>(null);

// 设置
const settings = ref<WeatherSettings>({
  unit: 'c',
  savedCities: [...POPULAR_CITIES.slice(0, 4)],
  currentCityId: DEFAULT_CITY.id,
  autoRefreshInterval: 30,
});

// 搜索与多城市
const searchQuery = ref('');
const isSearching = ref(false);
const searchResults = ref<CityLocation[]>([]);
const showCityDrawer = ref(false);
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let subInputUnlisten: (() => void) | null = null;

// ─────────────────────── 计算属性 ───────────────────────
const isFahrenheit = computed(() => settings.value.unit === 'f');

/** 温度格式化 */
function formatTemp(celsius: number): number {
  if (isFahrenheit.value) {
    return toFahrenheit(celsius);
  }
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

/** 7天最高与最低温度极值（用于计算气温范围柱状条） */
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
function getTempBarStyle(min: number, max: number) {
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

// ─────────────────────── 业务操作 ───────────────────────
/** 加载设置 */
async function loadSettings() {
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

/** 保存设置 */
async function saveSettings() {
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
function toggleUnit() {
  settings.value.unit = settings.value.unit === 'c' ? 'f' : 'c';
}

/** 加载天气数据 */
async function loadWeather(city: CityLocation) {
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
    catch {
      // 忽略
    }
  }
  catch (e: unknown) {
    errorMsg.value = e instanceof Error ? e.message : t('weather.fetchFailed');
  }
  finally {
    isLoading.value = false;
    isRefreshing.value = false;
  }
}

/** 手动刷新天气 */
async function refreshWeather() {
  if (isRefreshing.value || !weatherData.value)
    return;
  isRefreshing.value = true;
  await loadWeather(weatherData.value.city);
}

/** 切换所选城市 */
async function selectCity(city: CityLocation) {
  showCityDrawer.value = false;
  await loadWeather(city);
}

/** 添加并切换常用城市 */
async function addFavoriteCity(city: CityLocation) {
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
async function removeFavoriteCity(cityId: string | number, event: MouseEvent) {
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
function onSearchInput() {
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
    catch {
      searchResults.value = [];
    }
    finally {
      isSearching.value = false;
    }
  }, 350);
}

// ─────────────────────── 生命周期 ───────────────────────
onMounted(async () => {
  await loadSettings();

  // 尝试读取本地缓存
  try {
    const localCached = localStorage.getItem(STORAGE_DATA_KEY);
    if (localCached) {
      const parsed = JSON.parse(localCached);
      if (parsed && parsed.city && parsed.current) {
        weatherData.value = parsed;
        isLoading.value = false;
      }
    }
  }
  catch {
    // 忽略
  }

  // 确定加载的城市：
  let targetCity: CityLocation | undefined = settings.value.savedCities.find(
    c => c.id === settings.value.currentCityId,
  );

  if (!targetCity) {
    try {
      targetCity = await detectLocationByIp();
      if (!settings.value.savedCities.some(c => c.name === targetCity?.name)) {
        settings.value.savedCities.unshift(targetCity);
        settings.value.currentCityId = targetCity.id;
        void saveSettings();
      }
    }
    catch {
      targetCity = DEFAULT_CITY;
    }
  }

  await loadWeather(targetCity);

  // 联动顶部输入框快速搜索城市
  if (typeof fasty?.setSubInput === 'function') {
    try {
      subInputUnlisten = await fasty.setSubInput(
        ({ text }) => {
          searchQuery.value = text;
          onSearchInput();
        },
        t('weather.searchPlaceholder'),
        false,
      );
    }
    catch {
      // 忽略
    }
  }
});

onUnmounted(() => {
  if (subInputUnlisten) {
    subInputUnlisten();
    subInputUnlisten = null;
  }
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
  if (typeof fasty?.removeSubInput === 'function') {
    void fasty.removeSubInput();
  }
});

watch(
  () => settings.value.unit,
  () => {
    void saveSettings();
  },
);
</script>

<template>
  <div class="weather-container" :class="themeClass">
    <!-- 顶部轻量级操作导航栏 -->
    <header class="weather-topbar">
      <!-- 当前城市切换入口 -->
      <button class="city-selector-btn" :title="t('weather.favoriteCities')" @click="showCityDrawer = !showCityDrawer">
        <MapPin :size="14" class="pin-icon" />
        <span class="city-name">{{ weatherData?.city.name || t('weather.locating') }}</span>
        <span v-if="weatherData?.city.admin1" class="admin-name">{{ weatherData.city.admin1 }}</span>
        <span v-if="weatherData?.city.isCurrent" class="current-badge">{{ t('weather.currentLocation') }}</span>
        <ChevronRight :size="12" class="chevron-icon" />
      </button>

      <!-- 搜索输入框 -->
      <div class="search-box-wrap">
        <Search :size="13" class="search-icon" />
        <input
          v-model="searchQuery"
          type="text"
          class="weather-search-input"
          :placeholder="t('weather.searchPlaceholder')"
          @input="onSearchInput"
        >
        <Loader2 v-if="isSearching" :size="13" class="spinner-icon animate-spin" />
        <button
          v-else-if="searchQuery"
          class="clear-btn"
          @click="
            searchQuery = '';
            searchResults = [];
          "
        >
          <X :size="12" />
        </button>

        <!-- 搜索候选下拉面板 -->
        <div v-if="searchQuery && searchResults.length > 0" class="search-dropdown-menu">
          <button v-for="item in searchResults" :key="item.id" class="search-item-btn" @click="addFavoriteCity(item)">
            <div class="item-text">
              <span class="item-name">{{ item.name }}</span>
              <span class="item-sub">{{ item.admin1 }} · {{ item.country }}</span>
            </div>
            <Plus :size="14" class="add-icon" />
          </button>
        </div>
      </div>

      <!-- 右侧操作组（单位切换 / 刷新） -->
      <div class="top-actions">
        <button class="action-capsule-btn" :title="`切换为 ${isFahrenheit ? '°C' : '°F'}`" @click="toggleUnit">
          <span :class="{ active: !isFahrenheit }">°C</span>
          <span class="sep">/</span>
          <span :class="{ active: isFahrenheit }">°F</span>
        </button>

        <button
          class="icon-btn"
          :class="{ rotating: isRefreshing }"
          :title="t('weather.refresh')"
          @click="refreshWeather"
        >
          <RotateCw :size="13" />
        </button>
      </div>
    </header>

    <!-- 加载中占位 -->
    <div v-if="isLoading && !weatherData" class="weather-loading-view">
      <Loader2 :size="28" class="animate-spin loading-spinner" />
      <span class="loading-text">{{ t('weather.loading') }}</span>
    </div>

    <!-- 错误重试视图 -->
    <div v-else-if="errorMsg && !weatherData" class="weather-error-view">
      <p class="error-msg">
        {{ errorMsg }}
      </p>
      <button class="retry-btn" @click="refreshWeather">
        <RotateCw :size="13" />
        <span>{{ t('weather.retry') }}</span>
      </button>
    </div>

    <!-- 天气主体内容区 -->
    <main v-else-if="weatherData" class="weather-main-scroll">
      <!-- 1. 主视觉天气卡片 (Hero Card) -->
      <section class="hero-card">
        <div class="hero-left">
          <div class="hero-temp-row">
            <span class="hero-temp-val">{{ currentTempDisplay }}</span>
            <span class="hero-temp-unit">°</span>
          </div>
          <div class="hero-meta-row">
            <span class="hero-desc">{{ weatherData.current.weatherText }}</span>
            <span class="hero-dot">·</span>
            <span class="hero-highlow">
              {{ t('weather.highLow', { max: todayMaxDisplay, min: todayMinDisplay }) }}
            </span>
            <span class="hero-dot">·</span>
            <span class="hero-feelslike">
              {{ t('weather.feelsLike', { temp: apparentTempDisplay }) }}
            </span>
          </div>
        </div>

        <div class="hero-right">
          <!-- 天气大图标 -->
          <div class="hero-icon-wrap">
            <Sun v-if="weatherData.current.weatherIcon === 'sun'" :size="52" class="weather-svg sun" />
            <Moon v-else-if="weatherData.current.weatherIcon === 'moon'" :size="48" class="weather-svg moon" />
            <CloudSun
              v-else-if="weatherData.current.weatherIcon === 'cloud-sun'"
              :size="52"
              class="weather-svg cloud-sun"
            />
            <CloudMoon
              v-else-if="weatherData.current.weatherIcon === 'cloud-moon'"
              :size="52"
              class="weather-svg cloud-moon"
            />
            <CloudRain
              v-else-if="weatherData.current.weatherIcon === 'cloud-rain'"
              :size="52"
              class="weather-svg rain"
            />
            <CloudDrizzle
              v-else-if="weatherData.current.weatherIcon === 'cloud-drizzle'"
              :size="52"
              class="weather-svg drizzle"
            />
            <CloudSnow
              v-else-if="weatherData.current.weatherIcon === 'cloud-snow'"
              :size="52"
              class="weather-svg snow"
            />
            <CloudLightning
              v-else-if="weatherData.current.weatherIcon === 'cloud-lightning'"
              :size="52"
              class="weather-svg thunder"
            />
            <CloudFog v-else-if="weatherData.current.weatherIcon === 'cloud-fog'" :size="52" class="weather-svg fog" />
            <Cloud v-else :size="52" class="weather-svg cloud" />
          </div>

          <!-- 空气质量标签 -->
          <div v-if="weatherData.airQuality" class="aqi-pill">
            <span class="aqi-dot" :style="{ backgroundColor: weatherData.airQuality.aqiColor }" />
            <span class="aqi-text">AQI {{ weatherData.airQuality.aqi }} · {{ weatherData.airQuality.aqiText }}</span>
          </div>
        </div>
      </section>

      <!-- 2. 24 小时逐小时温度横滑卡片 -->
      <section class="section-card hourly-section">
        <h2 class="section-title">
          {{ t('weather.hourlyForecast') }}
        </h2>
        <div class="hourly-scroll-container">
          <div
            v-for="(item, idx) in weatherData.hourly"
            :key="item.displayTime"
            class="hourly-item"
            :class="{ active: idx === 0 }"
          >
            <span class="hourly-time">{{ item.displayTime }}</span>
            <div class="hourly-icon">
              <Sun v-if="item.weatherIcon === 'sun'" :size="20" class="sun" />
              <Moon v-else-if="item.weatherIcon === 'moon'" :size="18" class="moon" />
              <CloudSun v-else-if="item.weatherIcon === 'cloud-sun'" :size="20" class="cloud-sun" />
              <CloudMoon v-else-if="item.weatherIcon === 'cloud-moon'" :size="20" class="cloud-moon" />
              <CloudRain v-else-if="item.weatherIcon === 'cloud-rain'" :size="20" class="rain" />
              <CloudDrizzle v-else-if="item.weatherIcon === 'cloud-drizzle'" :size="20" class="drizzle" />
              <CloudSnow v-else-if="item.weatherIcon === 'cloud-snow'" :size="20" class="snow" />
              <CloudLightning v-else-if="item.weatherIcon === 'cloud-lightning'" :size="20" class="thunder" />
              <CloudFog v-else-if="item.weatherIcon === 'cloud-fog'" :size="20" class="fog" />
              <Cloud v-else :size="20" class="cloud" />
            </div>
            <span class="hourly-temp">{{ formatTemp(item.temperature) }}°</span>
            <div v-if="item.precipitationProbability > 0" class="hourly-pop">
              <Droplets :size="10" />
              <span>{{ item.precipitationProbability }}%</span>
            </div>
          </div>
        </div>
      </section>

      <!-- 3. 7 天天气趋势与区间进度条 (Apple Weather 风格) -->
      <section class="section-card daily-section">
        <h2 class="section-title">
          {{ t('weather.dailyForecast') }}
        </h2>
        <div class="daily-list">
          <div
            v-for="(day, idx) in weatherData.daily"
            :key="day.displayDay"
            class="daily-row"
            :class="{ is_today: idx === 0 }"
          >
            <div class="daily-day-name">
              {{ day.displayDay }}
            </div>

            <div class="daily-weather-info">
              <Sun v-if="day.weatherIcon === 'sun'" :size="16" class="sun" />
              <Moon v-else-if="day.weatherIcon === 'moon'" :size="16" class="moon" />
              <CloudSun v-else-if="day.weatherIcon === 'cloud-sun'" :size="16" class="cloud-sun" />
              <CloudMoon v-else-if="day.weatherIcon === 'cloud-moon'" :size="16" class="cloud-moon" />
              <CloudRain v-else-if="day.weatherIcon === 'cloud-rain'" :size="16" class="rain" />
              <CloudDrizzle v-else-if="day.weatherIcon === 'cloud-drizzle'" :size="16" class="drizzle" />
              <CloudSnow v-else-if="day.weatherIcon === 'cloud-snow'" :size="16" class="snow" />
              <CloudLightning v-else-if="day.weatherIcon === 'cloud-lightning'" :size="16" class="thunder" />
              <CloudFog v-else-if="day.weatherIcon === 'cloud-fog'" :size="16" class="fog" />
              <Cloud v-else :size="16" class="cloud" />
              <span class="daily-desc">{{ day.weatherText }}</span>
            </div>

            <!-- 最低温 -->
            <span class="daily-min-temp">{{ formatTemp(day.tempMin) }}°</span>

            <!-- 温度区间柱状图条 -->
            <div class="daily-bar-track">
              <div class="daily-bar-fill" :style="getTempBarStyle(day.tempMin, day.tempMax)" />
            </div>

            <!-- 最高温 -->
            <span class="daily-max-temp">{{ formatTemp(day.tempMax) }}°</span>
          </div>
        </div>
      </section>

      <!-- 4. 生活气象指标网格 (2x3) -->
      <section class="metrics-grid">
        <!-- 空气质量卡片 -->
        <div class="metric-card">
          <div class="metric-header">
            <span class="metric-title">{{ t('weather.airQualityTitle') }}</span>
          </div>
          <div class="metric-main-val">
            {{ weatherData.airQuality ? weatherData.airQuality.aqi : '--' }}
            <span class="metric-sub-val" :style="{ color: weatherData.airQuality?.aqiColor }">
              {{ weatherData.airQuality?.aqiText }}
            </span>
          </div>
          <div class="metric-footer">
            <span>PM2.5: {{ weatherData.airQuality?.pm25 ?? '--' }}</span>
            <span class="sep">·</span>
            <span>PM10: {{ weatherData.airQuality?.pm10 ?? '--' }}</span>
          </div>
        </div>

        <!-- 紫外线指数 -->
        <div class="metric-card">
          <div class="metric-header">
            <span class="metric-title">{{ t('weather.uvTitle') }}</span>
          </div>
          <div class="metric-main-val">
            {{ todayDaily?.uvIndexMax ?? 0 }}
            <span class="metric-sub-val" :style="{ color: uvMeta.color }">
              {{ uvMeta.label }}
            </span>
          </div>
          <div class="metric-footer">
            <span>{{ uvMeta.desc }}</span>
          </div>
        </div>

        <!-- 风向风力 -->
        <div class="metric-card">
          <div class="metric-header">
            <Wind :size="14" class="metric-icon" />
            <span class="metric-title">{{ t('weather.windTitle') }}</span>
          </div>
          <div class="metric-main-val">
            {{ weatherData.current.windDirectionText }}
            <span class="metric-sub-val">{{ weatherData.current.windSpeed }} km/h</span>
          </div>
          <div class="metric-footer">
            <span>{{ windLevelDisplay }}</span>
          </div>
        </div>

        <!-- 相对湿度 -->
        <div class="metric-card">
          <div class="metric-header">
            <Droplets :size="14" class="metric-icon" />
            <span class="metric-title">{{ t('weather.humidityTitle') }}</span>
          </div>
          <div class="metric-main-val">
            {{ weatherData.current.humidity }}%
          </div>
          <div class="metric-footer">
            <span>露点 {{ formatTemp(weatherData.current.apparentTemperature) }}°</span>
          </div>
        </div>

        <!-- 日出与日落 -->
        <div class="metric-card">
          <div class="metric-header">
            <Sunrise :size="14" class="metric-icon" />
            <span class="metric-title">{{ t('weather.sunTitle') }}</span>
          </div>
          <div class="sun-times-row">
            <div class="sun-item">
              <Sunrise :size="13" class="sun-icon" />
              <span>{{ todayDaily?.sunrise || '--:--' }}</span>
            </div>
            <div class="sun-item">
              <Sunset :size="13" class="sun-icon" />
              <span>{{ todayDaily?.sunset || '--:--' }}</span>
            </div>
          </div>
          <div class="metric-footer">
            <span>{{ t('weather.sunrise') }}与{{ t('weather.sunset') }}</span>
          </div>
        </div>

        <!-- 气压 -->
        <div class="metric-card">
          <div class="metric-header">
            <Gauge :size="14" class="metric-icon" />
            <span class="metric-title">{{ t('weather.pressureTitle') }}</span>
          </div>
          <div class="metric-main-val">
            {{ weatherData.current.surfacePressure }}
            <span class="metric-unit">hPa</span>
          </div>
          <div class="metric-footer">
            <span>标准常压 1013 hPa</span>
          </div>
        </div>
      </section>
    </main>

    <!-- ──────────────── 多城市管理滑出抽屉 ──────────────── -->
    <transition name="drawer-fade">
      <div v-if="showCityDrawer" class="city-drawer-backdrop" @click="showCityDrawer = false">
        <aside class="city-drawer" @click.stop>
          <div class="drawer-header">
            <span class="drawer-title">{{ t('weather.favoriteCities') }}</span>
            <button class="close-drawer-btn" @click="showCityDrawer = false">
              <X :size="15" />
            </button>
          </div>

          <div class="drawer-city-list">
            <div
              v-for="c in settings.savedCities"
              :key="c.id"
              class="city-row"
              :class="{ active: c.id === settings.currentCityId }"
              @click="selectCity(c)"
            >
              <div class="city-info">
                <span class="c-name">{{ c.name }}</span>
                <span class="c-sub">{{ c.admin1 }} · {{ c.country }}</span>
                <span v-if="c.isCurrent" class="c-tag">{{ t('weather.currentLocation') }}</span>
              </div>
              <button
                v-if="settings.savedCities.length > 1"
                class="del-city-btn"
                :title="t('weather.removeCity')"
                @click="removeFavoriteCity(c.id, $event)"
              >
                <Trash2 :size="13" />
              </button>
            </div>
          </div>

          <!-- 常用热门城市推荐 -->
          <div class="preset-section">
            <span class="preset-label">热门推荐</span>
            <div class="preset-chips">
              <button v-for="p in POPULAR_CITIES" :key="p.id" class="preset-chip" @click="addFavoriteCity(p)">
                {{ p.name }}
              </button>
            </div>
          </div>
        </aside>
      </div>
    </transition>
  </div>
</template>

<style scoped>
/* ──────────────── 主容器与动态气象微光 ──────────────── */
.weather-container {
  position: relative;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  user-select: none;
  font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif);
  background-color: var(--color-bg-primary);
  color: var(--color-text-primary);
  transition:
    background-color 0.3s ease,
    color 0.3s ease;
  --weather-ambient-color: rgba(59, 130, 246, 0.05);
  background-image: radial-gradient(circle at 50% -20%, var(--weather-ambient-color) 0%, transparent 65%);
}

/* 动态背景微光色彩（随天气细腻微调，完全不喧宾夺主） */
.weather-container.theme-sunny {
  --weather-ambient-color: rgba(245, 158, 11, 0.08);
}
.weather-container.theme-night {
  --weather-ambient-color: rgba(99, 102, 241, 0.08);
}
.weather-container.theme-night-cloudy {
  --weather-ambient-color: rgba(79, 70, 229, 0.07);
}
.weather-container.theme-cloudy {
  --weather-ambient-color: rgba(100, 116, 139, 0.07);
}
.weather-container.theme-overcast {
  --weather-ambient-color: rgba(71, 85, 105, 0.08);
}
.weather-container.theme-rain {
  --weather-ambient-color: rgba(59, 130, 246, 0.08);
}
.weather-container.theme-snow {
  --weather-ambient-color: rgba(56, 189, 248, 0.08);
}
.weather-container.theme-thunder {
  --weather-ambient-color: rgba(147, 51, 234, 0.08);
}
.weather-container.theme-fog {
  --weather-ambient-color: rgba(148, 163, 184, 0.08);
}

:global(.dark) .weather-container.theme-sunny {
  --weather-ambient-color: rgba(245, 158, 11, 0.12);
}
:global(.dark) .weather-container.theme-rain {
  --weather-ambient-color: rgba(59, 130, 246, 0.12);
}
:global(.dark) .weather-container.theme-thunder {
  --weather-ambient-color: rgba(147, 51, 234, 0.12);
}

/* ──────────────── 顶部操作导航栏 ──────────────── */
.weather-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  gap: 12px;
  z-index: 10;
  background: var(--color-bg-primary);
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}

.city-selector-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md, 8px);
  padding: 5px 10px;
  color: var(--color-text-primary);
  cursor: pointer;
  transition: all 0.15s ease;
  flex-shrink: 0;
}
.city-selector-btn:hover {
  background: var(--color-bg-tertiary);
  border-color: var(--color-border);
}
.pin-icon {
  color: var(--color-accent);
}
.city-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
  letter-spacing: 0.2px;
}
.admin-name {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.current-badge {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: var(--radius-sm, 4px);
  background: rgba(10, 132, 255, 0.12);
  color: var(--color-accent);
  font-weight: 500;
}
.chevron-icon {
  color: var(--color-text-tertiary);
}

/* 搜索框 */
.search-box-wrap {
  position: relative;
  flex: 1;
  max-width: 260px;
}
.search-icon {
  position: absolute;
  left: 9px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-text-tertiary);
}
.weather-search-input {
  width: 100%;
  box-sizing: border-box;
  padding: 5px 28px 5px 28px;
  border-radius: var(--radius-md, 8px);
  border: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  font-size: 12px;
  outline: none;
  transition: all 0.15s ease;
}
.weather-search-input:focus {
  background: var(--color-bg-primary);
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px rgba(10, 132, 255, 0.15);
}
.weather-search-input::placeholder {
  color: var(--color-text-tertiary);
}
.clear-btn,
.spinner-icon {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  background: transparent;
  border: none;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.clear-btn:hover {
  color: var(--color-text-primary);
}

/* 搜索候选下拉面板 */
.search-dropdown-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md, 8px);
  padding: 4px;
  box-shadow: var(--shadow-window, 0 8px 24px rgba(0, 0, 0, 0.12));
  z-index: 100;
  max-height: 220px;
  overflow-y: auto;
}
.search-item-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  border-radius: var(--radius-sm, 4px);
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease;
}
.search-item-btn:hover {
  background: var(--color-bg-secondary);
}
.item-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.item-name {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary);
}
.item-sub {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
.add-icon {
  color: var(--color-text-tertiary);
}

/* 右侧操作按钮 */
.top-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.action-capsule-btn {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 4px 8px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md, 8px);
  color: var(--color-text-tertiary);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.action-capsule-btn:hover {
  background: var(--color-bg-tertiary);
}
.action-capsule-btn .active {
  color: var(--color-accent);
  font-weight: 700;
}
.action-capsule-btn .sep {
  opacity: 0.4;
}
.icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-md, 8px);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all 0.15s ease;
}
.icon-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.icon-btn.rotating svg {
  animation: spin 0.6s linear infinite;
}

/* ──────────────── 主滚动区域 ──────────────── */
.weather-main-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 14px 18px 24px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* macOS 风格原生卡片基底 */
.hero-card,
.section-card,
.metric-card {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-lg, 12px);
  box-shadow: var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.05));
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}
.hero-card:hover,
.section-card:hover,
.metric-card:hover {
  border-color: var(--color-border);
}

/* ──────────────── 1. 主视觉天气卡片 ──────────────── */
.hero-card {
  padding: 18px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.hero-temp-row {
  display: flex;
  align-items: flex-start;
  line-height: 1;
}
.hero-temp-val {
  font-size: 56px;
  font-weight: 200;
  letter-spacing: -2px;
  color: var(--color-text-primary);
}
.hero-temp-unit {
  font-size: 28px;
  font-weight: 300;
  margin-top: 4px;
  color: var(--color-text-secondary);
}
.hero-meta-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  font-size: 13px;
  color: var(--color-text-secondary);
}
.hero-desc {
  font-weight: 600;
  font-size: 14px;
  color: var(--color-text-primary);
}
.hero-dot {
  color: var(--color-text-tertiary);
}
.hero-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
}
.hero-icon-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
}
.weather-svg.sun {
  color: #f59e0b;
}
.weather-svg.cloud-sun {
  color: #f59e0b;
}
.weather-svg.rain,
.weather-svg.drizzle {
  color: #3b82f6;
}
.weather-svg.snow {
  color: #0284c7;
}
.weather-svg.thunder {
  color: #eab308;
}
.weather-svg.cloud,
.weather-svg.fog {
  color: #64748b;
}
.weather-svg.moon,
.weather-svg.cloud-moon {
  color: #818cf8;
}

.aqi-pill {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 20px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border-light);
  box-shadow: var(--shadow-sm);
}
.aqi-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.aqi-text {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-primary);
  letter-spacing: 0.2px;
}

/* ──────────────── 2. 24小时逐小时横滑 ──────────────── */
.section-card {
  padding: 12px 16px;
}
.section-title {
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-tertiary);
  margin: 0 0 10px 0;
}
.hourly-scroll-container {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding-bottom: 4px;
}
.hourly-scroll-container::-webkit-scrollbar {
  height: 4px;
}
.hourly-scroll-container::-webkit-scrollbar-thumb {
  background: var(--color-border);
  border-radius: 4px;
}
.hourly-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 48px;
  padding: 8px 6px;
  border-radius: var(--radius-md, 8px);
  transition: all 0.15s ease;
}
.hourly-item:hover {
  background: var(--color-bg-tertiary);
}
.hourly-item.active {
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border-light);
  box-shadow: var(--shadow-sm);
}
.hourly-time {
  font-size: 11px;
  color: var(--color-text-secondary);
}
.hourly-icon {
  margin: 2px 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.hourly-icon .sun {
  color: #f59e0b;
}
.hourly-icon .cloud-sun {
  color: #f59e0b;
}
.hourly-icon .rain,
.hourly-icon .drizzle {
  color: #3b82f6;
}
.hourly-icon .snow {
  color: #0284c7;
}
.hourly-icon .thunder {
  color: #eab308;
}
.hourly-icon .cloud,
.hourly-icon .fog {
  color: #64748b;
}
.hourly-icon .moon,
.hourly-icon .cloud-moon {
  color: #818cf8;
}

.hourly-temp {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}
.hourly-pop {
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: 10px;
  color: var(--color-accent);
  font-weight: 500;
}

/* ──────────────── 3. 7 天天气趋势条 ──────────────── */
.daily-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.daily-row {
  display: grid;
  grid-template-columns: 46px 86px 36px 1fr 36px;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  padding: 6px 4px;
  border-radius: var(--radius-sm, 4px);
  transition: background 0.12s ease;
}
.daily-row:hover {
  background: var(--color-bg-tertiary);
}
.daily-day-name {
  font-weight: 500;
  color: var(--color-text-primary);
}
.daily-row.is_today .daily-day-name {
  font-weight: 700;
  color: var(--color-accent);
}
.daily-weather-info {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--color-text-secondary);
}
.daily-weather-info .sun,
.daily-weather-info .cloud-sun {
  color: #f59e0b;
}
.daily-weather-info .rain,
.daily-weather-info .drizzle {
  color: #3b82f6;
}
.daily-weather-info .snow {
  color: #0284c7;
}
.daily-weather-info .thunder {
  color: #eab308;
}
.daily-weather-info .cloud,
.daily-weather-info .fog {
  color: #64748b;
}
.daily-weather-info .moon,
.daily-weather-info .cloud-moon {
  color: #818cf8;
}

.daily-desc {
  font-size: 11px;
  color: var(--color-text-secondary);
  white-space: nowrap;
}
.daily-min-temp {
  text-align: right;
  color: var(--color-text-tertiary);
  font-weight: 500;
}
.daily-max-temp {
  text-align: left;
  color: var(--color-text-primary);
  font-weight: 600;
}
.daily-bar-track {
  position: relative;
  height: 5px;
  background: var(--color-bg-tertiary);
  border-radius: 3px;
  overflow: hidden;
}
.daily-bar-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 3px;
  background: linear-gradient(90deg, #38bdf8 0%, #fbbf24 60%, #f97316 100%);
}

/* ──────────────── 4. 生活指标卡片网格 ──────────────── */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}
.metric-card {
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 94px;
}
.metric-header {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--color-text-tertiary);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  font-weight: 600;
}
.metric-icon {
  color: var(--color-accent);
}
.metric-main-val {
  font-size: 20px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 6px 0 4px 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.metric-sub-val {
  font-size: 12px;
  font-weight: 500;
}
.metric-unit {
  font-size: 12px;
  font-weight: normal;
  color: var(--color-text-tertiary);
}
.metric-footer {
  font-size: 11px;
  color: var(--color-text-tertiary);
  display: flex;
  align-items: center;
  gap: 6px;
}
.metric-footer .sep {
  opacity: 0.4;
}

.sun-times-row {
  display: flex;
  align-items: center;
  gap: 14px;
  margin: 6px 0;
}
.sun-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary);
}
.sun-icon {
  color: #f59e0b;
}

/* ──────────────── 多城市管理抽屉 ──────────────── */
.city-drawer-backdrop {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  z-index: 50;
  display: flex;
}
.city-drawer {
  width: 270px;
  height: 100%;
  background: var(--color-bg-primary);
  border-right: 1px solid var(--color-border);
  box-shadow: var(--shadow-window, 0 8px 30px rgba(0, 0, 0, 0.2));
  display: flex;
  flex-direction: column;
  padding: 14px;
}
.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--color-border-light);
}
.drawer-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}
.close-drawer-btn {
  background: transparent;
  border: none;
  color: var(--color-text-tertiary);
  cursor: pointer;
  padding: 2px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
}
.close-drawer-btn:hover {
  color: var(--color-text-primary);
  background: var(--color-bg-secondary);
}
.drawer-city-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.city-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: var(--radius-md, 8px);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  cursor: pointer;
  transition: all 0.15s ease;
}
.city-row:hover {
  background: var(--color-bg-tertiary);
  border-color: var(--color-border);
}
.city-row.active {
  background: rgba(10, 132, 255, 0.08);
  border-color: var(--color-accent);
}
.city-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.c-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}
.c-sub {
  font-size: 10px;
  color: var(--color-text-tertiary);
}
.c-tag {
  font-size: 9px;
  background: rgba(10, 132, 255, 0.15);
  color: var(--color-accent);
  padding: 1px 4px;
  border-radius: 3px;
  width: fit-content;
  margin-top: 2px;
  font-weight: 500;
}
.del-city-btn {
  background: transparent;
  border: none;
  color: var(--color-text-tertiary);
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.del-city-btn:hover {
  color: var(--color-error);
  background: rgba(255, 59, 48, 0.1);
}

.preset-section {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--color-border-light);
}
.preset-label {
  font-size: 11px;
  color: var(--color-text-tertiary);
  margin-bottom: 6px;
  display: block;
}
.preset-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.preset-chip {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-sm, 4px);
  color: var(--color-text-secondary);
  font-size: 11px;
  padding: 3px 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.preset-chip:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
  border-color: var(--color-border);
}

/* 抽屉进出动效 */
.drawer-fade-enter-active,
.drawer-fade-leave-active {
  transition: opacity 0.2s ease;
}
.drawer-fade-enter-active .city-drawer,
.drawer-fade-leave-active .city-drawer {
  transition: transform 0.25s ease;
}
.drawer-fade-enter-from,
.drawer-fade-leave-to {
  opacity: 0;
}
.drawer-fade-enter-from .city-drawer,
.drawer-fade-leave-to .city-drawer {
  transform: translateX(-100%);
}

/* 状态视图 */
.weather-loading-view,
.weather-error-view {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
}
.loading-spinner {
  color: var(--color-accent);
}
.loading-text {
  font-size: 13px;
  color: var(--color-text-secondary);
}
.error-msg {
  font-size: 13px;
  color: var(--color-error);
}
.retry-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: var(--radius-md, 8px);
  border: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.retry-btn:hover {
  background: var(--color-bg-tertiary);
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
