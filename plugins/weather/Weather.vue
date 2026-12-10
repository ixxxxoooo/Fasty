<!-- @author ixxxxoooo -->
<!-- 天气预报插件 — 接入 Open-Meteo 与 IP 本地化免费气象接口，macOS 原生磨砂质感，24小时与7天预报，完全适配 Fasty 统一设计语言 -->
<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import WeatherCityDrawer from './components/WeatherCityDrawer.vue';
import WeatherDailySection from './components/WeatherDailySection.vue';
import WeatherHeroCard from './components/WeatherHeroCard.vue';
import WeatherHourlySection from './components/WeatherHourlySection.vue';
import WeatherMetricsGrid from './components/WeatherMetricsGrid.vue';
import WeatherStatusView from './components/WeatherStatusView.vue';
import WeatherTopBar from './components/WeatherTopBar.vue';
import { useWeatherCities } from './composables/useWeatherCities';
import { useWeatherData } from './composables/useWeatherData';
import { useWeatherDisplay } from './composables/useWeatherDisplay';
import { useWeatherSettings } from './composables/useWeatherSettings';

const { t } = useI18n();

const { settings, isFahrenheit, loadSettings, saveSettings, toggleUnit } = useWeatherSettings();

const { isLoading, isRefreshing, errorMsg, weatherData, loadCachedData, loadWeather, refreshWeather } = useWeatherData({
  settings,
  saveSettings,
  t,
});

const {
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
} = useWeatherCities({ settings, loadWeather, saveSettings });

const {
  formatTemp,
  currentTempDisplay,
  apparentTempDisplay,
  todayDaily,
  todayMaxDisplay,
  todayMinDisplay,
  getTempBarStyle,
  themeClass,
  uvMeta,
  windLevelDisplay,
} = useWeatherDisplay({ weatherData, settings });

onMounted(async () => {
  await loadSettings();
  loadCachedData();

  const targetCity = await resolveInitialCity();
  await loadWeather(targetCity);
});

onUnmounted(() => {
  cleanupSearchTimer();
});
</script>

<template>
  <div class="weather-container" :class="themeClass">
    <WeatherTopBar
      :weather-data="weatherData"
      :search-query="searchQuery"
      :is-searching="isSearching"
      :search-results="searchResults"
      :is-fahrenheit="isFahrenheit"
      :is-refreshing="isRefreshing"
      @update:search-query="searchQuery = $event"
      @search-input="onSearchInput"
      @clear-search="clearSearch"
      @toggle-city-drawer="showCityDrawer = !showCityDrawer"
      @add-favorite-city="addFavoriteCity"
      @toggle-unit="toggleUnit"
      @refresh-weather="refreshWeather"
    />

    <WeatherStatusView v-if="isLoading && !weatherData" mode="loading" />

    <WeatherStatusView
      v-else-if="errorMsg && !weatherData"
      mode="error"
      :error-msg="errorMsg"
      @retry="refreshWeather"
    />

    <main v-else-if="weatherData" class="weather-main-scroll">
      <WeatherHeroCard
        :weather-data="weatherData"
        :current-temp-display="currentTempDisplay"
        :today-max-display="todayMaxDisplay"
        :today-min-display="todayMinDisplay"
        :apparent-temp-display="apparentTempDisplay"
        :theme-class="themeClass"
      />

      <WeatherHourlySection :hourly="weatherData.hourly" :format-temp="formatTemp" />

      <WeatherDailySection :daily="weatherData.daily" :format-temp="formatTemp" :get-temp-bar-style="getTempBarStyle" />

      <WeatherMetricsGrid
        :weather-data="weatherData"
        :today-daily="todayDaily"
        :uv-meta="uvMeta"
        :wind-level-display="windLevelDisplay"
        :format-temp="formatTemp"
      />
    </main>

    <WeatherCityDrawer
      :visible="showCityDrawer"
      :settings="settings"
      @close="showCityDrawer = false"
      @select-city="selectCity"
      @add-favorite-city="addFavoriteCity"
      @remove-favorite-city="removeFavoriteCity"
    />
  </div>
</template>

<style scoped>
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
    background-color var(--duration-slow) var(--ease-standard),
    color var(--duration-slow) var(--ease-standard);
}

.weather-main-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 14px 18px 24px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
</style>
