<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { ThemeMode } from '@/stores/settings';
import { Palette } from 'lucide-vue-next';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const settingsStore = useSettingsStore();

/** 主题选项 */
const themeOptions = computed(() => [
  {
    value: 'system' as ThemeMode,
    label: t('settings.appearance.followSystem'),
    desc: t('settings.appearance.followSystemDesc'),
  },
  { value: 'light' as ThemeMode, label: t('settings.appearance.light'), desc: t('settings.appearance.lightDesc') },
  { value: 'dark' as ThemeMode, label: t('settings.appearance.dark'), desc: t('settings.appearance.darkDesc') },
]);

/** 更新主题设置 */
async function updateTheme(theme: ThemeMode) {
  try {
    await settingsStore.updateSetting('theme', theme);
  }
  catch (e) {
    logger.error('settings', '更新主题失败', e);
  }
}
</script>

<template>
  <section class="settings-section">
    <div class="section-header">
      <Palette :size="20" class="section-header-icon" />
      <div>
        <h2 class="section-title">
          {{ $t('settings.appearance.title') }}
        </h2>
        <p class="section-desc">
          {{ $t('settings.appearance.desc') }}
        </p>
      </div>
    </div>

    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.appearance.theme') }}
      </h3>
      <div class="theme-picker">
        <button
          v-for="opt in themeOptions"
          :key="opt.value"
          class="theme-option"
          :class="[{ active: settingsStore.theme === opt.value }]"
          @click="updateTheme(opt.value)"
        >
          <span class="theme-label">{{ opt.label }}</span>
          <span class="theme-desc">{{ opt.desc }}</span>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
@import './settings-section-shared.css';
/* ─── 主题选择器 ─── */
.theme-picker {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.theme-option {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border: 2px solid var(--color-border-light);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  cursor: pointer;
  text-align: center;
  transition: all 0.15s;
}
.theme-option:hover {
  border-color: var(--color-accent);
}
.theme-option.active {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary));
}
.theme-label {
  font-size: 13px;
  font-weight: 600;
}
.theme-desc {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
</style>
