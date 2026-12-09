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
          <span class="theme-swatch" :class="`theme-swatch--${opt.value}`" aria-hidden="true">
            <i class="swatch-bar" />
            <i class="swatch-line" />
            <i class="swatch-line short" />
          </span>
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
  gap: var(--space-5);
  padding: var(--space-6) 0;
}
.theme-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-4);
  border: none;
  border-radius: var(--radius-lg);
  background: var(--color-bg-primary);
  box-shadow: inset 0 0 0 0.5px var(--color-border);
  cursor: pointer;
  text-align: center;
  transition:
    box-shadow var(--duration-normal) var(--ease-standard),
    background-color var(--duration-normal) var(--ease-standard),
    transform var(--duration-fast) var(--ease-emphasized);
}
.theme-option:hover {
  box-shadow: inset 0 0 0 1px var(--color-accent-ring);
}
.theme-option:active {
  transform: scale(0.985);
}
.theme-option.active {
  box-shadow:
    inset 0 0 0 1.5px var(--color-accent),
    0 0 0 3px var(--color-accent-soft);
  background: var(--color-accent-soft);
}
.theme-label {
  font-size: var(--text-base);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--tracking-tight);
}
.theme-desc {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

/* 主题预览缩略图：展示目标主题的固定配色，不随当前主题变化（非主题色） */
.theme-swatch {
  --sw-bg: #ffffff;
  --sw-bar: #e8e8ed;
  --sw-line: #d2d2d7;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-3);
  margin-bottom: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--sw-bg);
  box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.12);
}
.theme-swatch--dark {
  --sw-bg: #1c1c1e;
  --sw-bar: #3a3a3c;
  --sw-line: #48484a;
}
/* 跟随系统：对角线一分为二 */
.theme-swatch--system {
  background: linear-gradient(135deg, #ffffff 50%, #1c1c1e 50%);
  --sw-bar: #8e8e93;
  --sw-line: #8e8e93;
}
.swatch-bar {
  display: block;
  height: 5px;
  width: 40%;
  border-radius: var(--radius-pill);
  background: var(--color-accent);
}
.swatch-line {
  display: block;
  height: 4px;
  border-radius: var(--radius-pill);
  background: var(--sw-line);
}
.swatch-line.short {
  width: 60%;
}
</style>
