<!-- @author ixxxxoooo -->
<!-- 多城市管理滑出抽屉 -->
<script setup lang="ts">
import type { CityLocation, WeatherSettings } from '../types';
import { Trash2, X } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';
import { POPULAR_CITIES } from '../weatherApi';

defineProps<{
  visible: boolean
  settings: WeatherSettings
}>();

const emit = defineEmits<{
  close: []
  selectCity: [city: CityLocation]
  addFavoriteCity: [city: CityLocation]
  removeFavoriteCity: [cityId: string | number, event: MouseEvent]
}>();

const { t } = useI18n();
</script>

<template>
  <transition name="drawer-fade">
    <div v-if="visible" class="city-drawer-backdrop" @click="emit('close')">
      <aside class="city-drawer" @click.stop>
        <div class="drawer-header">
          <span class="drawer-title">{{ t('weather.favoriteCities') }}</span>
          <button class="close-drawer-btn" @click="emit('close')">
            <X :size="15" />
          </button>
        </div>

        <div class="drawer-city-list">
          <div
            v-for="c in settings.savedCities"
            :key="c.id"
            class="city-row"
            :class="{ active: c.id === settings.currentCityId }"
            @click="emit('selectCity', c)"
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
              @click="emit('removeFavoriteCity', c.id, $event)"
            >
              <Trash2 :size="13" />
            </button>
          </div>
        </div>

        <div class="preset-section">
          <span class="preset-label">{{ $t('weather.popularCities') }}</span>
          <div class="preset-chips">
            <button v-for="p in POPULAR_CITIES" :key="p.id" class="preset-chip" @click="emit('addFavoriteCity', p)">
              {{ p.name }}
            </button>
          </div>
        </div>
      </aside>
    </div>
  </transition>
</template>

<style scoped>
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
  border-bottom: 0.5px solid var(--color-separator);
}
.drawer-title {
  font-size: var(--text-base);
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
  border: 0.5px solid var(--color-separator);
  cursor: pointer;
  transition: all var(--duration-normal) ease;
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
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}
.c-sub {
  font-size: var(--text-2xs);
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
  border-radius: var(--radius-sm);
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
  border-top: 0.5px solid var(--color-separator);
}
.preset-label {
  font-size: var(--text-xs);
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
  border: 0.5px solid var(--color-separator);
  border-radius: var(--radius-sm, 4px);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  padding: 3px 8px;
  cursor: pointer;
  transition: all var(--duration-normal) ease;
}
.preset-chip:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
  border-color: var(--color-border);
}

.drawer-fade-enter-active,
.drawer-fade-leave-active {
  transition: opacity var(--duration-slow) ease;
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
</style>
