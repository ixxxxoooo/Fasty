<!-- @author ixxxxoooo -->
<!-- 主视觉天气卡片 — 当前温度、描述、AQI -->
<script setup lang="ts">
import type { WeatherData } from '../types';
import { useI18n } from 'vue-i18n';
import WeatherIcon from './WeatherIcon.vue';

defineProps<{
  weatherData: WeatherData
  currentTempDisplay: string | number
  todayMaxDisplay: string | number
  todayMinDisplay: string | number
  apparentTempDisplay: string | number
}>();

const { t } = useI18n();
</script>

<template>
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
      <div class="hero-icon-wrap">
        <WeatherIcon :icon="weatherData.current.weatherIcon" :size="52" variant="hero" />
      </div>

      <div v-if="weatherData.airQuality" class="aqi-pill">
        <span class="aqi-dot" :style="{ backgroundColor: weatherData.airQuality.aqiColor }" />
        <span class="aqi-text">AQI {{ weatherData.airQuality.aqi }} · {{ weatherData.airQuality.aqiText }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.hero-card {
  background: var(--color-bg-secondary);
  border: 0.5px solid var(--color-separator);
  border-radius: var(--radius-lg, 12px);
  box-shadow: var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.05));
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
  padding: 18px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.hero-card:hover {
  border-color: var(--color-border);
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
  font-size: var(--text-base);
  color: var(--color-text-secondary);
}
.hero-desc {
  font-weight: 600;
  font-size: var(--text-md);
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

.aqi-pill {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 20px;
  background: var(--color-bg-primary);
  border: 0.5px solid var(--color-separator);
  box-shadow: var(--shadow-sm);
}
.aqi-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.aqi-text {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-primary);
  letter-spacing: 0.2px;
}
</style>
