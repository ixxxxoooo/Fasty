<!-- @author ixxxxoooo -->
<!-- 24 小时逐小时预报横滑卡片 -->
<script setup lang="ts">
import type { HourlyForecastItem } from '../types';
import { Droplets } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';
import WeatherIcon from './WeatherIcon.vue';

defineProps<{
  hourly: HourlyForecastItem[]
  formatTemp: (celsius: number) => number
}>();

const { t } = useI18n();
</script>

<template>
  <section class="section-card hourly-section">
    <h2 class="section-title">
      {{ t('weather.hourlyForecast') }}
    </h2>
    <div class="hourly-scroll-container">
      <div v-for="(item, idx) in hourly" :key="item.displayTime" class="hourly-item" :class="{ active: idx === 0 }">
        <span class="hourly-time">{{ item.displayTime }}</span>
        <div class="hourly-icon">
          <WeatherIcon :icon="item.weatherIcon" :size="20" variant="hourly" />
        </div>
        <span class="hourly-temp">{{ formatTemp(item.temperature) }}°</span>
        <div v-if="item.precipitationProbability > 0" class="hourly-pop">
          <Droplets :size="10" />
          <span>{{ item.precipitationProbability }}%</span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.section-card {
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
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
</style>
