<!-- @author ixxxxoooo -->
<!-- 生活气象指标网格 (2x3) -->
<script setup lang="ts">
import type { DailyForecastItem, WeatherData } from '../types';
import { Droplets, Gauge, Sunrise, Sunset, Wind } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';

defineProps<{
  weatherData: WeatherData
  todayDaily: DailyForecastItem | null
  uvMeta: { label: string, desc: string, color: string }
  windLevelDisplay: string
  formatTemp: (celsius: number) => number
}>();

const { t } = useI18n();
</script>

<template>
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
        <span>{{ t('weather.dewPoint', { temp: formatTemp(weatherData.current.apparentTemperature) }) }}</span>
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
        <span>{{ t('weather.sunriseAndSunset', { sunrise: t('weather.sunrise'), sunset: t('weather.sunset') }) }}</span>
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
        <span>{{ t('weather.standardPressure') }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
}
.metric-card {
  background: var(--color-bg-secondary);
  border: 0.5px solid var(--color-separator);
  border-radius: var(--radius-lg, 12px);
  box-shadow: var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.05));
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 94px;
}
.metric-card:hover {
  border-color: var(--color-border);
}
.metric-header {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  font-weight: 600;
}
.metric-icon {
  color: var(--color-accent);
}
.metric-main-val {
  font-size: var(--text-2xl);
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 6px 0 4px 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.metric-sub-val {
  font-size: var(--text-sm);
  font-weight: 500;
}
.metric-unit {
  font-size: var(--text-sm);
  font-weight: normal;
  color: var(--color-text-tertiary);
}
.metric-footer {
  font-size: var(--text-xs);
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
  font-size: var(--text-base);
  font-weight: 500;
  color: var(--color-text-primary);
}
.sun-icon {
  color: #f59e0b;
}
</style>
