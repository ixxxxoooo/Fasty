<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { ThemeMode } from '@/stores/settings';
import type { DesignDirection, IconStyle, MotionMode } from '@/utils/appearance';
import { Palette } from 'lucide-vue-next';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import PluginIcon from '@/components/common/PluginIcon.vue';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';

/** 图标风格预览用的示例插件（icon 名称 + 插件 ID，覆盖不同分类色相） */
const ICON_PREVIEW_SAMPLES = [
  { icon: 'braces', pluginId: 'json-formatter' },
  { icon: 'sticky-note', pluginId: 'sticky-notes' },
  { icon: 'globe', pluginId: 'ip-query' },
  { icon: 'bot', pluginId: 'ai-chat' },
] as const;
const ICON_PREVIEW_SIZE = 30;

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

/** 设计方向选项 */
const designOptions = computed(() => [
  {
    value: 'native' as DesignDirection,
    label: t('settings.appearance.designNative'),
    desc: t('settings.appearance.designNativeDesc'),
  },
  {
    value: 'minimal' as DesignDirection,
    label: t('settings.appearance.designMinimal'),
    desc: t('settings.appearance.designMinimalDesc'),
  },
  {
    value: 'vivid' as DesignDirection,
    label: t('settings.appearance.designVivid'),
    desc: t('settings.appearance.designVividDesc'),
  },
]);

/** 图标风格选项 */
const iconStyleOptions = computed(() => [
  {
    value: 'minimal' as IconStyle,
    label: t('settings.appearance.iconMinimal'),
    desc: t('settings.appearance.iconMinimalDesc'),
  },
  {
    value: 'vivid' as IconStyle,
    label: t('settings.appearance.iconVivid'),
    desc: t('settings.appearance.iconVividDesc'),
  },
  {
    value: 'native' as IconStyle,
    label: t('settings.appearance.iconNative'),
    desc: t('settings.appearance.iconNativeDesc'),
  },
]);

/** 动画档位选项 */
const motionOptions = computed(() => [
  {
    value: 'off' as MotionMode,
    label: t('settings.appearance.motionOff'),
    desc: t('settings.appearance.motionOffDesc'),
  },
  {
    value: 'subtle' as MotionMode,
    label: t('settings.appearance.motionSubtle'),
    desc: t('settings.appearance.motionSubtleDesc'),
  },
  {
    value: 'rich' as MotionMode,
    label: t('settings.appearance.motionRich'),
    desc: t('settings.appearance.motionRichDesc'),
  },
]);

/** 界面密度选项（对应 compact_mode 布尔设置） */
const densityOptions = computed(() => [
  {
    value: 'false',
    label: t('settings.appearance.densityNormal'),
    desc: t('settings.appearance.densityNormalDesc'),
  },
  {
    value: 'true',
    label: t('settings.appearance.densityCompact'),
    desc: t('settings.appearance.densityCompactDesc'),
  },
]);

/** 托盘样式选项 */
const trayStyleOptions = computed(() => [
  {
    value: 'menu',
    label: t('settings.appearance.trayMenu'),
    desc: t('settings.appearance.trayMenuDesc'),
  },
  {
    value: 'panel',
    label: t('settings.appearance.trayPanel'),
    desc: t('settings.appearance.trayPanelDesc'),
  },
]);

/** 更新外观类设置（主题 / 设计方向 / 图标风格 / 动画 / 密度 / 托盘样式） */
async function updateAppearance(
  key: 'theme' | 'design' | 'icon_style' | 'motion' | 'compact_mode' | 'tray_style',
  value: string,
) {
  try {
    await settingsStore.updateSetting(key, value);
  }
  catch (e) {
    logger.error('settings', `更新外观设置失败: ${key}`, e);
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
          @click="updateAppearance('theme', opt.value)"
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

    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.appearance.design') }}
      </h3>
      <p class="group-desc">
        {{ $t('settings.appearance.designDesc') }}
      </p>
      <div class="theme-picker">
        <button
          v-for="opt in designOptions"
          :key="opt.value"
          class="theme-option"
          :class="[{ active: settingsStore.design === opt.value }]"
          @click="updateAppearance('design', opt.value)"
        >
          <span class="design-preview" :class="`design-preview--${opt.value}`" aria-hidden="true">
            <i class="dp-search" />
            <i class="dp-row dp-row--sel" />
            <i class="dp-row" />
            <i class="dp-row short" />
          </span>
          <span class="theme-label">{{ opt.label }}</span>
          <span class="theme-desc">{{ opt.desc }}</span>
        </button>
      </div>
    </div>

    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.appearance.iconStyle') }}
      </h3>
      <p class="group-desc">
        {{ $t('settings.appearance.iconStyleDesc') }}
      </p>
      <div class="theme-picker">
        <button
          v-for="opt in iconStyleOptions"
          :key="opt.value"
          class="theme-option"
          :class="[{ active: settingsStore.iconStyle === opt.value }]"
          @click="updateAppearance('icon_style', opt.value)"
        >
          <span class="icon-preview" aria-hidden="true">
            <PluginIcon
              v-for="sample in ICON_PREVIEW_SAMPLES"
              :key="sample.pluginId"
              :icon="sample.icon"
              :plugin-id="sample.pluginId"
              :size="ICON_PREVIEW_SIZE"
              :variant="opt.value"
            />
          </span>
          <span class="theme-label">{{ opt.label }}</span>
          <span class="theme-desc">{{ opt.desc }}</span>
        </button>
      </div>
    </div>

    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.appearance.motion') }}
      </h3>
      <p class="group-desc">
        {{ $t('settings.appearance.motionDesc') }}
      </p>
      <div class="theme-picker">
        <button
          v-for="opt in motionOptions"
          :key="opt.value"
          class="theme-option"
          :class="[{ active: settingsStore.motion === opt.value }]"
          @click="updateAppearance('motion', opt.value)"
        >
          <span class="theme-label">{{ opt.label }}</span>
          <span class="theme-desc">{{ opt.desc }}</span>
        </button>
      </div>
    </div>

    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.appearance.density') }}
      </h3>
      <p class="group-desc">
        {{ $t('settings.appearance.densityDesc') }}
      </p>
      <div class="theme-picker">
        <button
          v-for="opt in densityOptions"
          :key="opt.value"
          class="theme-option"
          :class="[{ active: String(settingsStore.compactMode) === opt.value }]"
          @click="updateAppearance('compact_mode', opt.value)"
        >
          <span class="theme-label">{{ opt.label }}</span>
          <span class="theme-desc">{{ opt.desc }}</span>
        </button>
      </div>
    </div>

    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.appearance.trayStyle') }}
      </h3>
      <p class="group-desc">
        {{ $t('settings.appearance.trayStyleDesc') }}
      </p>
      <div class="theme-picker">
        <button
          v-for="opt in trayStyleOptions"
          :key="opt.value"
          class="theme-option"
          :class="[{ active: settingsStore.trayStyle === opt.value }]"
          @click="updateAppearance('tray_style', opt.value)"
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

/* 设计方向预览：固定展示目标方向的圆角 / 选中态，不随当前方向变化 */
.design-preview {
  --dp-radius: var(--radius-md);
  --dp-sel: var(--color-accent);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: 100%;
  margin-bottom: var(--space-3);
  padding: var(--space-3);
  border-radius: var(--dp-radius);
  background: var(--color-bg-secondary);
}
.design-preview--minimal {
  --dp-radius: 6px;
  --dp-sel: var(--color-fill-active);
}
.design-preview--vivid {
  --dp-radius: 14px;
  --dp-sel: linear-gradient(135deg, var(--color-accent), color-mix(in srgb, var(--color-accent) 55%, #a855f7));
}
.dp-search {
  display: block;
  height: 6px;
  width: 55%;
  margin-bottom: var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--color-text-tertiary);
}
.dp-row {
  display: block;
  height: 8px;
  border-radius: calc(var(--dp-radius) / 2);
  background: var(--color-fill-active);
}
.dp-row.short {
  width: 70%;
}
.dp-row--sel {
  background: var(--dp-sel);
}
.design-preview--minimal .dp-row--sel {
  box-shadow: inset 2px 0 0 var(--color-accent);
}

/* 分组说明文字 */
.group-desc {
  padding-top: var(--space-5);
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

/* 图标风格预览：4 个示例图标一排，窄卡片内不换行 */
.icon-preview {
  display: flex;
  justify-content: center;
  gap: var(--space-3);
  width: 100%;
  margin-bottom: var(--space-3);
  padding: var(--space-4) 0;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
}
</style>
