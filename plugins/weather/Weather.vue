<!-- @author ixxxxoooo -->
<!-- 天气预报插件 — 接入 Open-Meteo 与 IP 本地化免费气象接口，macOS 原生玻璃拟态，24小时与7天预报 -->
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
import { computed, onMounted, ref, watch } from 'vue';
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

/** 天气主题渐变类名 */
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

// ─────────────────────── 数据加载与持久化 ───────────────────────
async function saveSettings() {
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings.value));
    await fasty.db.put('weather', 'settings_v1', JSON.stringify(settings.value));
  }
  catch {
    // 忽略
  }
}

async function loadSettings() {
  try {
    const local = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (local) {
      settings.value = { ...settings.value, ...JSON.parse(local) };
      return;
    }
    const db = await fasty.db.get('weather', 'settings_v1');
    if (db && typeof db === 'string') {
      settings.value = { ...settings.value, ...JSON.parse(db) };
    }
  }
  catch {
    // 忽略
  }
}

async function loadWeather(city: CityLocation, force = false) {
  if (!force && weatherData.value?.city.id === city.id && Date.now() - weatherData.value.updatedAt < 10 * 60 * 1000) {
    return;
  }

  isLoading.value = true;
  errorMsg.value = null;

  try {
    const data = await fetchWeatherData(city);
    weatherData.value = data;
    try {
      localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(data));
      await fasty.db.put('weather', 'data_v1', JSON.stringify(data));
    }
    catch {
      // 忽略
    }
  }
  catch (err: any) {
    errorMsg.value = err?.message || t('weather.loadError');
  }
  finally {
    isLoading.value = false;
  }
}

async function refreshWeather() {
  if (!weatherData.value?.city || isRefreshing.value)
    return;
  isRefreshing.value = true;
  try {
    await loadWeather(weatherData.value.city, true);
  }
  finally {
    setTimeout(() => {
      isRefreshing.value = false;
    }, 600);
  }
}

function selectCity(city: CityLocation) {
  settings.value.currentCityId = city.id;
  void saveSettings();
  showCityDrawer.value = false;
  searchQuery.value = '';
  searchResults.value = [];
  void loadWeather(city, true);
}

function addFavoriteCity(city: CityLocation) {
  if (!settings.value.savedCities.some(c => c.id === city.id || (c.name === city.name && c.admin1 === city.admin1))) {
    settings.value.savedCities.push(city);
    void saveSettings();
  }
  selectCity(city);
}

function removeFavoriteCity(cityId: string | number, e: Event) {
  e.stopPropagation();
  settings.value.savedCities = settings.value.savedCities.filter(c => c.id !== cityId);
  void saveSettings();
}

function toggleUnit() {
  settings.value.unit = settings.value.unit === 'c' ? 'f' : 'c';
  void saveSettings();
}

// ─────────────────────── 城市搜索处理 ───────────────────────
function onSearchInput() {
  const q = searchQuery.value.trim();
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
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
  // 1. 如果已有选中的当前城市，加载该城市
  // 2. 否则通过 IP 自动获取当前所在位置
  let targetCity: CityLocation | undefined = settings.value.savedCities.find(
    c => c.id === settings.value.currentCityId,
  );

  if (!targetCity) {
    try {
      targetCity = await detectLocationByIp();
      // 将当前定位加入常用城市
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

  await loadWeather(targetCity, true);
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
    <!-- 顶部操作导航栏 -->
    <header class="weather-topbar">
      <!-- 当前城市切换入口 -->
      <button class="city-selector-btn" :title="t('weather.favoriteCities')" @click="showCityDrawer = !showCityDrawer">
        <MapPin :size="15" class="pin-icon" />
        <span class="city-name">{{ weatherData?.city.name || t('weather.locating') }}</span>
        <span v-if="weatherData?.city.admin1" class="admin-name">{{ weatherData.city.admin1 }}</span>
        <span v-if="weatherData?.city.isCurrent" class="current-badge">{{ t('weather.currentLocation') }}</span>
        <ChevronRight :size="13" class="chevron-icon" />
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
          <RotateCw :size="14" />
        </button>
      </div>
    </header>

    <!-- 加载中占位 -->
    <div v-if="isLoading && !weatherData" class="weather-loading-view">
      <Loader2 :size="32" class="animate-spin text-white/80" />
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
            <Sun v-if="weatherData.current.weatherIcon === 'sun'" :size="58" class="weather-svg sun" />
            <Moon v-else-if="weatherData.current.weatherIcon === 'moon'" :size="54" class="weather-svg moon" />
            <CloudSun
              v-else-if="weatherData.current.weatherIcon === 'cloud-sun'"
              :size="58"
              class="weather-svg cloud-sun"
            />
            <CloudMoon
              v-else-if="weatherData.current.weatherIcon === 'cloud-moon'"
              :size="58"
              class="weather-svg cloud-moon"
            />
            <CloudRain
              v-else-if="weatherData.current.weatherIcon === 'cloud-rain'"
              :size="58"
              class="weather-svg rain"
            />
            <CloudDrizzle
              v-else-if="weatherData.current.weatherIcon === 'cloud-drizzle'"
              :size="58"
              class="weather-svg drizzle"
            />
            <CloudSnow
              v-else-if="weatherData.current.weatherIcon === 'cloud-snow'"
              :size="58"
              class="weather-svg snow"
            />
            <CloudLightning
              v-else-if="weatherData.current.weatherIcon === 'cloud-lightning'"
              :size="58"
              class="weather-svg thunder"
            />
            <CloudFog v-else-if="weatherData.current.weatherIcon === 'cloud-fog'" :size="58" class="weather-svg fog" />
            <Cloud v-else :size="58" class="weather-svg cloud" />
          </div>

          <!-- 空气质量标签 -->
          <div
            v-if="weatherData.airQuality"
            class="aqi-pill"
            :style="{ backgroundColor: weatherData.airQuality.aqiColor }"
          >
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
          <div v-for="(item, idx) in weatherData.hourly" :key="idx" class="hourly-item" :class="{ active: idx === 0 }">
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
          <div v-for="(day, idx) in weatherData.daily" :key="idx" class="daily-row" :class="{ is_today: idx === 0 }">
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
    <transition name="drawer">
      <aside v-if="showCityDrawer" class="city-drawer" @click.stop>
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
    </transition>
  </div>
</template>

<style scoped>
/* ──────────────── 主容器与动态气象渐变背景 ──────────────── */
.weather-container {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 520px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  user-select: none;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, sans-serif;
  color: #ffffff;
  transition: background 0.8s ease;
}

/* 动态背景主题色 */
.theme-sunny {
  background: linear-gradient(145deg, #1e60bb 0%, #3a86ff 45%, #60a5fa 100%);
}
.theme-night {
  background: linear-gradient(145deg, #0b132b 0%, #1c2541 60%, #3a506b 100%);
}
.theme-night-cloudy {
  background: linear-gradient(145deg, #0d1b2a 0%, #1b263b 50%, #415a77 100%);
}
.theme-cloudy {
  background: linear-gradient(145deg, #2b4560 0%, #4a6fa5 55%, #749bc2 100%);
}
.theme-overcast {
  background: linear-gradient(145deg, #374151 0%, #4b5563 50%, #6b7280 100%);
}
.theme-rain {
  background: linear-gradient(145deg, #1f2937 0%, #374151 45%, #475569 100%);
}
.theme-snow {
  background: linear-gradient(145deg, #2c3e50 0%, #4ca1af 60%, #c4e0e5 100%);
}
.theme-thunder {
  background: linear-gradient(145deg, #111827 0%, #1e1b4b 50%, #312e81 100%);
}
.theme-fog {
  background: linear-gradient(145deg, #4b5563 0%, #64748b 55%, #94a3b8 100%);
}

/* ──────────────── 顶部操作栏 ──────────────── */
.weather-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 18px;
  gap: 12px;
  z-index: 10;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  background: rgba(0, 0, 0, 0.12);
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}

.city-selector-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 8px;
  padding: 5px 10px;
  color: #fff;
  cursor: pointer;
  transition: all 0.2s ease;
  flex-shrink: 0;
}
.city-selector-btn:hover {
  background: rgba(255, 255, 255, 0.26);
  transform: translateY(-1px);
}
.city-name {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.3px;
}
.admin-name {
  font-size: 12px;
  opacity: 0.75;
}
.current-badge {
  font-size: 9px;
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.28);
  color: #fff;
}
.chevron-icon {
  opacity: 0.65;
}

/* 搜索框 */
.search-box-wrap {
  position: relative;
  flex: 1;
  max-width: 320px;
}
.search-icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  opacity: 0.6;
}
.weather-search-input {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 30px 6px 28px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  font-size: 12px;
  outline: none;
  transition: all 0.2s ease;
}
.weather-search-input:focus {
  background: rgba(255, 255, 255, 0.24);
  border-color: rgba(255, 255, 255, 0.45);
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.2);
}
.weather-search-input::placeholder {
  color: rgba(255, 255, 255, 0.55);
}
.clear-btn,
.spinner-icon {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  background: transparent;
  border: none;
  color: #fff;
  opacity: 0.7;
  cursor: pointer;
}

/* 搜索下拉面板 */
.search-dropdown-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  background: rgba(24, 28, 38, 0.95);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 10px;
  padding: 4px;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35);
  z-index: 100;
  max-height: 220px;
  overflow-y: auto;
}
.search-item-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: #fff;
  text-align: left;
  cursor: pointer;
  transition: background 0.15s ease;
}
.search-item-btn:hover {
  background: rgba(255, 255, 255, 0.14);
}
.item-text {
  display: flex;
  flex-direction: column;
}
.item-name {
  font-size: 13px;
  font-weight: 500;
}
.item-sub {
  font-size: 11px;
  opacity: 0.6;
}
.add-icon {
  opacity: 0.6;
}

/* 右侧操作按钮 */
.top-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.action-capsule-btn {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 4px 8px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 7px;
  color: rgba(255, 255, 255, 0.7);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s;
}
.action-capsule-btn:hover {
  background: rgba(255, 255, 255, 0.24);
}
.action-capsule-btn .active {
  color: #fff;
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
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: #fff;
  cursor: pointer;
  transition: all 0.2s;
}
.icon-btn:hover {
  background: rgba(255, 255, 255, 0.26);
}
.icon-btn.rotating svg {
  animation: spin 0.6s linear infinite;
}

/* ──────────────── 主滚动区域 ──────────────── */
.weather-main-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px 24px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* 玻璃拟态卡片基底 */
.hero-card,
.section-card,
.metric-card {
  background: rgba(255, 255, 255, 0.14);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 14px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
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
  font-size: 64px;
  font-weight: 200;
  letter-spacing: -2px;
}
.hero-temp-unit {
  font-size: 32px;
  font-weight: 300;
  margin-top: 6px;
  opacity: 0.8;
}
.hero-meta-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: 13px;
  opacity: 0.92;
}
.hero-desc {
  font-weight: 600;
  font-size: 14px;
}
.hero-dot {
  opacity: 0.5;
}
.hero-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
}
.hero-icon-wrap {
  filter: drop-shadow(0 6px 12px rgba(0, 0, 0, 0.15));
}
.weather-svg.sun {
  color: #fbbf24;
}
.weather-svg.cloud-sun {
  color: #fde047;
}
.weather-svg.rain,
.weather-svg.drizzle {
  color: #60a5fa;
}
.weather-svg.snow {
  color: #e0f2fe;
}
.weather-svg.thunder {
  color: #facc15;
}
.weather-svg.cloud,
.weather-svg.fog {
  color: #e2e8f0;
}
.weather-svg.moon,
.weather-svg.cloud-moon {
  color: #cbd5e1;
}

.aqi-pill {
  padding: 3px 10px;
  border-radius: 20px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
}
.aqi-text {
  font-size: 11px;
  font-weight: 600;
  color: #fff;
  letter-spacing: 0.2px;
}

/* ──────────────── 2. 24小时逐小时横滑 ──────────────── */
.section-card {
  padding: 14px 16px;
}
.section-title {
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  opacity: 0.72;
  margin: 0 0 10px 0;
}
.hourly-scroll-container {
  display: flex;
  gap: 14px;
  overflow-x: auto;
  padding-bottom: 4px;
}
.hourly-scroll-container::-webkit-scrollbar {
  height: 4px;
}
.hourly-scroll-container::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.24);
  border-radius: 4px;
}
.hourly-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 48px;
  padding: 6px 4px;
  border-radius: 8px;
  transition: background 0.15s;
}
.hourly-item.active {
  background: rgba(255, 255, 255, 0.12);
}
.hourly-time {
  font-size: 11px;
  opacity: 0.8;
}
.hourly-icon {
  margin: 2px 0;
}
.hourly-temp {
  font-size: 13px;
  font-weight: 600;
}
.hourly-pop {
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: 9px;
  color: #93c5fd;
}

/* ──────────────── 3. 7 天天气趋势条 ──────────────── */
.daily-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.daily-row {
  display: grid;
  grid-template-columns: 46px 86px 36px 1fr 36px;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  padding: 2px 0;
}
.daily-day-name {
  font-weight: 500;
  opacity: 0.9;
}
.daily-row.is_today .daily-day-name {
  font-weight: 700;
  color: #fff;
}
.daily-weather-info {
  display: flex;
  align-items: center;
  gap: 5px;
}
.daily-desc {
  font-size: 11px;
  opacity: 0.82;
  white-space: nowrap;
}
.daily-min-temp {
  text-align: right;
  opacity: 0.7;
  font-weight: 500;
}
.daily-max-temp {
  text-align: left;
  font-weight: 600;
}
.daily-bar-track {
  position: relative;
  height: 5px;
  background: rgba(0, 0, 0, 0.18);
  border-radius: 3px;
  overflow: hidden;
}
.daily-bar-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 3px;
  background: linear-gradient(90deg, #60a5fa 0%, #fbbf24 60%, #f97316 100%);
}

/* ──────────────── 4. 生活指标卡片网格 ──────────────── */
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}
.metric-card {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 96px;
}
.metric-header {
  display: flex;
  align-items: center;
  gap: 5px;
  opacity: 0.7;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.metric-main-val {
  font-size: 22px;
  font-weight: 600;
  margin: 6px 0 4px 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.metric-sub-val {
  font-size: 13px;
  font-weight: 500;
}
.metric-unit {
  font-size: 12px;
  font-weight: normal;
  opacity: 0.75;
}
.metric-footer {
  font-size: 11px;
  opacity: 0.75;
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
}

/* ──────────────── 多城市管理抽屉 ──────────────── */
.city-drawer {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 270px;
  background: rgba(18, 22, 32, 0.94);
  backdrop-filter: blur(28px);
  -webkit-backdrop-filter: blur(28px);
  border-right: 1px solid rgba(255, 255, 255, 0.16);
  box-shadow: 4px 0 24px rgba(0, 0, 0, 0.35);
  z-index: 50;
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
  border-bottom: 1px solid rgba(255, 255, 255, 0.12);
}
.drawer-title {
  font-size: 13px;
  font-weight: 600;
}
.close-drawer-btn {
  background: transparent;
  border: none;
  color: #fff;
  opacity: 0.7;
  cursor: pointer;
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
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.08);
  cursor: pointer;
  transition: all 0.15s;
}
.city-row:hover {
  background: rgba(255, 255, 255, 0.16);
}
.city-row.active {
  background: rgba(255, 255, 255, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.3);
}
.city-info {
  display: flex;
  flex-direction: column;
}
.c-name {
  font-size: 13px;
  font-weight: 600;
}
.c-sub {
  font-size: 10px;
  opacity: 0.6;
}
.c-tag {
  font-size: 9px;
  background: rgba(59, 130, 246, 0.6);
  padding: 1px 4px;
  border-radius: 3px;
  width: fit-content;
  margin-top: 2px;
}
.del-city-btn {
  background: transparent;
  border: none;
  color: rgba(255, 255, 255, 0.5);
  cursor: pointer;
  padding: 4px;
}
.del-city-btn:hover {
  color: #ef4444;
}

.preset-section {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}
.preset-label {
  font-size: 11px;
  opacity: 0.6;
  margin-bottom: 6px;
  display: block;
}
.preset-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.preset-chip {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 6px;
  color: #fff;
  font-size: 11px;
  padding: 3px 8px;
  cursor: pointer;
  transition: background 0.15s;
}
.preset-chip:hover {
  background: rgba(255, 255, 255, 0.22);
}

/* 抽屉进出动效 */
.drawer-enter-active,
.drawer-leave-active {
  transition:
    transform 0.25s ease,
    opacity 0.25s ease;
}
.drawer-enter-from,
.drawer-leave-to {
  transform: translateX(-100%);
  opacity: 0;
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
.loading-text,
.error-msg {
  font-size: 13px;
  opacity: 0.85;
}
.retry-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.25);
  background: rgba(255, 255, 255, 0.18);
  color: #fff;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
}
.retry-btn:hover {
  background: rgba(255, 255, 255, 0.28);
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
