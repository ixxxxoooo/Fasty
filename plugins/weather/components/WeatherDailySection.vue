<!-- @author ixxxxoooo -->
<!-- 7 天天气趋势与温度区间进度条 -->
<script setup lang="ts">
import type { DailyForecastItem } from '../types';
import { useI18n } from 'vue-i18n';
import WeatherIcon from './WeatherIcon.vue';

defineProps<{
  daily: DailyForecastItem[]
  formatTemp: (celsius: number) => number
  getTempBarStyle: (min: number, max: number) => { left: string, width: string }
}>();

const { t } = useI18n();
</script>

<template>
  <section class="section-card daily-section">
    <h2 class="section-title">
      {{ t('weather.dailyForecast') }}
    </h2>
    <div class="daily-list">
      <div v-for="(day, idx) in daily" :key="day.displayDay" class="daily-row" :class="{ is_today: idx === 0 }">
        <div class="daily-day-name">
          {{ day.displayDay }}
        </div>

        <div class="daily-weather-info">
          <WeatherIcon :icon="day.weatherIcon" :size="16" variant="daily" />
          <span class="daily-desc">{{ day.weatherText }}</span>
        </div>

        <span class="daily-min-temp">{{ formatTemp(day.tempMin) }}°</span>

        <div class="daily-bar-track">
          <div class="daily-bar-fill" :style="getTempBarStyle(day.tempMin, day.tempMax)" />
        </div>

        <span class="daily-max-temp">{{ formatTemp(day.tempMax) }}°</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.section-card {
  background: var(--color-bg-secondary);
  border: 0.5px solid var(--color-separator);
  border-radius: var(--radius-lg, 12px);
  box-shadow: var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.05));
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
  padding: 12px 16px;
}
.section-card:hover {
  border-color: var(--color-border);
}

.section-title {
  font-size: var(--text-xs);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--color-text-tertiary);
  margin: 0 0 10px 0;
}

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
  font-size: var(--text-sm);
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
.daily-desc {
  font-size: var(--text-xs);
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
</style>
