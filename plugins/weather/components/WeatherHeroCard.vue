<!-- @author ixxxxoooo -->
<!-- 主视觉天气卡片 — 当前温度、描述、AQI -->
<script setup lang="ts">
import type { WeatherData } from '../types';
import { MapPin } from 'lucide-vue-next';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { DEFAULT_WEATHER_HUE, WEATHER_THEME_HUE } from '../weatherConstants';
import WeatherIcon from './WeatherIcon.vue';

const props = defineProps<{
  weatherData: WeatherData
  themeClass: string
  currentTempDisplay: string | number
  todayMaxDisplay: string | number
  todayMinDisplay: string | number
  apparentTempDisplay: string | number
}>();

const { t } = useI18n();

/** 渐变色相：随天气氛围主题变化 */
const hue = computed(() => WEATHER_THEME_HUE[props.themeClass] ?? DEFAULT_WEATHER_HUE);

/** 城市标签：城市 · 省/区 */
const cityLabel = computed(() => {
  const { name, admin1 } = props.weatherData.city;
  return [name, admin1 && admin1 !== name ? admin1 : ''].filter(Boolean).join(' · ');
});
</script>

<template>
  <section class="hero-card" :style="{ '--wx-h': hue }">
    <div class="hero-left">
      <span class="hero-city"><MapPin :size="12" />{{ cityLabel }}</span>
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
        <WeatherIcon :icon="weatherData.current.weatherIcon" :size="64" variant="onhero" />
      </div>

      <div v-if="weatherData.airQuality" class="aqi-pill">
        <span class="aqi-dot" :style="{ backgroundColor: weatherData.airQuality.aqiColor }" />
        <span class="aqi-text">AQI {{ weatherData.airQuality.aqi }} · {{ weatherData.airQuality.aqiText }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 渐变色相由天气氛围主题驱动（--wx-h），文字使用主按钮前景色 token */
.hero-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-8) var(--space-10);
  border-radius: var(--radius-xl);
  background: linear-gradient(150deg, hsl(var(--wx-h) 80% 60%), hsl(calc(var(--wx-h) + 30) 70% 46%));
  color: var(--color-btn-primary-fg);
  transition: background var(--duration-slow) var(--ease-standard);
}
.hero-city {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-sm);
  opacity: 0.85;
}
.hero-temp-row {
  display: flex;
  align-items: flex-start;
  line-height: 1;
}
.hero-temp-val {
  font-size: var(--text-display);
  font-weight: var(--weight-light);
  letter-spacing: -0.04em;
}
.hero-temp-unit {
  margin-top: var(--space-2);
  font-size: var(--text-lg);
  font-weight: var(--weight-light);
  opacity: 0.85;
}
.hero-meta-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-top: var(--space-4);
  font-size: var(--text-base);
  opacity: 0.9;
}
.hero-desc {
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
}
.hero-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-5);
}
.hero-icon-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
}
.aqi-pill {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-1) var(--space-5);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-btn-primary-fg) 22%, transparent);
  backdrop-filter: blur(var(--blur-sm, 8px));
}
.aqi-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}
.aqi-text {
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}
</style>
