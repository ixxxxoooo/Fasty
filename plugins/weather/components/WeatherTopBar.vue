<!-- @author ixxxxoooo -->
<!-- 天气插件顶部操作栏 — 城市切换、搜索、单位切换、刷新 -->
<script setup lang="ts">
import type { CityLocation, WeatherData } from '../types';
import { ChevronRight, Loader2, MapPin, Plus, RotateCw, Search, X } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';

defineProps<{
  weatherData: WeatherData | null
  searchQuery: string
  isSearching: boolean
  searchResults: CityLocation[]
  isFahrenheit: boolean
  isRefreshing: boolean
}>();

const emit = defineEmits<{
  'update:searchQuery': [value: string]
  'toggleCityDrawer': []
  'searchInput': []
  'clearSearch': []
  'addFavoriteCity': [city: CityLocation]
  'toggleUnit': []
  'refreshWeather': []
}>();

const { t } = useI18n();
</script>

<template>
  <header class="weather-topbar">
    <button class="city-selector-btn" :title="t('weather.favoriteCities')" @click="emit('toggleCityDrawer')">
      <MapPin :size="14" class="pin-icon" />
      <span class="city-name">{{ weatherData?.city.name || t('weather.locating') }}</span>
      <span v-if="weatherData?.city.admin1" class="admin-name">{{ weatherData.city.admin1 }}</span>
      <span v-if="weatherData?.city.isCurrent" class="current-badge">{{ t('weather.currentLocation') }}</span>
      <ChevronRight :size="12" class="chevron-icon" />
    </button>

    <div class="search-box-wrap">
      <Search :size="13" class="search-icon" />
      <input
        :value="searchQuery"
        type="text"
        class="weather-search-input"
        :placeholder="t('weather.searchPlaceholder')"
        @input="
          emit('update:searchQuery', ($event.target as HTMLInputElement).value);
          emit('searchInput');
        "
      >
      <Loader2 v-if="isSearching" :size="13" class="spinner-icon animate-spin" />
      <button v-else-if="searchQuery" class="clear-btn" @click="emit('clearSearch')">
        <X :size="12" />
      </button>

      <div v-if="searchQuery && searchResults.length > 0" class="search-dropdown-menu">
        <button
          v-for="item in searchResults"
          :key="item.id"
          class="search-item-btn"
          @click="emit('addFavoriteCity', item)"
        >
          <div class="item-text">
            <span class="item-name">{{ item.name }}</span>
            <span class="item-sub">{{ item.admin1 }} · {{ item.country }}</span>
          </div>
          <Plus :size="14" class="add-icon" />
        </button>
      </div>
    </div>

    <div class="top-actions">
      <button
        class="action-capsule-btn"
        :title="t('weather.toggleUnitTitle', { unit: isFahrenheit ? '°C' : '°F' })"
        @click="emit('toggleUnit')"
      >
        <span :class="{ active: !isFahrenheit }">°C</span>
        <span class="sep">/</span>
        <span :class="{ active: isFahrenheit }">°F</span>
      </button>

      <button
        class="icon-btn"
        :class="{ rotating: isRefreshing }"
        :title="t('weather.refresh')"
        @click="emit('refreshWeather')"
      >
        <RotateCw :size="13" />
      </button>
    </div>
  </header>
</template>

<style scoped>
@import './WeatherTopBar.css';
</style>
