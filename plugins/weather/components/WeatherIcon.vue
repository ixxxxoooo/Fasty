<!-- @author ixxxxoooo -->
<!-- 天气图标 — 根据 weatherIcon 名称渲染对应 Lucide 图标 -->
<script setup lang="ts">
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
} from 'lucide-vue-next';

defineProps<{
  icon: string
  size?: number
  variant?: 'hero' | 'hourly' | 'daily' | 'onhero'
}>();
</script>

<template>
  <Sun v-if="icon === 'sun'" :size="size ?? 20" class="weather-icon sun" :class="[variant ?? 'hourly']" />
  <Moon v-else-if="icon === 'moon'" :size="size ?? 18" class="weather-icon moon" :class="[variant ?? 'hourly']" />
  <CloudSun
    v-else-if="icon === 'cloud-sun'"
    :size="size ?? 20"
    class="weather-icon cloud-sun"
    :class="[variant ?? 'hourly']"
  />
  <CloudMoon
    v-else-if="icon === 'cloud-moon'"
    :size="size ?? 20"
    class="weather-icon cloud-moon"
    :class="[variant ?? 'hourly']"
  />
  <CloudRain
    v-else-if="icon === 'cloud-rain'"
    :size="size ?? 20"
    class="weather-icon rain"
    :class="[variant ?? 'hourly']"
  />
  <CloudDrizzle
    v-else-if="icon === 'cloud-drizzle'"
    :size="size ?? 20"
    class="weather-icon drizzle"
    :class="[variant ?? 'hourly']"
  />
  <CloudSnow
    v-else-if="icon === 'cloud-snow'"
    :size="size ?? 20"
    class="weather-icon snow"
    :class="[variant ?? 'hourly']"
  />
  <CloudLightning
    v-else-if="icon === 'cloud-lightning'"
    :size="size ?? 20"
    class="weather-icon thunder"
    :class="[variant ?? 'hourly']"
  />
  <CloudFog
    v-else-if="icon === 'cloud-fog'"
    :size="size ?? 20"
    class="weather-icon fog"
    :class="[variant ?? 'hourly']"
  />
  <Cloud v-else :size="size ?? 20" class="weather-icon cloud" :class="[variant ?? 'hourly']" />
</template>

<style scoped>
/* 渐变主视觉卡片上的白色线条图标 */
.weather-icon.onhero {
  color: var(--color-btn-primary-fg);
  filter: drop-shadow(0 8px 14px color-mix(in srgb, var(--color-text-primary) 22%, transparent));
}

.weather-icon.hero.sun,
.weather-icon.hero.cloud-sun {
  color: #f59e0b;
}
.weather-icon.hero.rain,
.weather-icon.hero.drizzle {
  color: #3b82f6;
}
.weather-icon.hero.snow {
  color: #0284c7;
}
.weather-icon.hero.thunder {
  color: #eab308;
}
.weather-icon.hero.cloud,
.weather-icon.hero.fog {
  color: #64748b;
}
.weather-icon.hero.moon,
.weather-icon.hero.cloud-moon {
  color: #818cf8;
}

.weather-icon.hourly.sun,
.weather-icon.hourly.cloud-sun,
.weather-icon.daily.sun,
.weather-icon.daily.cloud-sun {
  color: #f59e0b;
}
.weather-icon.hourly.rain,
.weather-icon.hourly.drizzle,
.weather-icon.daily.rain,
.weather-icon.daily.drizzle {
  color: #3b82f6;
}
.weather-icon.hourly.snow,
.weather-icon.daily.snow {
  color: #0284c7;
}
.weather-icon.hourly.thunder,
.weather-icon.daily.thunder {
  color: #eab308;
}
.weather-icon.hourly.cloud,
.weather-icon.hourly.fog,
.weather-icon.daily.cloud,
.weather-icon.daily.fog {
  color: #64748b;
}
.weather-icon.hourly.moon,
.weather-icon.hourly.cloud-moon,
.weather-icon.daily.moon,
.weather-icon.daily.cloud-moon {
  color: #818cf8;
}
</style>
