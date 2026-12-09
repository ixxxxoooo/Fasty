<!-- @author ixxxxoooo -->
<!-- 微信读书风格阅读设置面板（悬浮底部） -->
<script setup lang="ts">
import type { ReaderFontFamily, ReaderPageMode, ReaderSettings, ReaderTheme } from '../types';
import { AlignJustify, Eye, EyeOff, Minus, Plus, ScrollText } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';

const props = defineProps<{
  visible: boolean
  settings: ReaderSettings
}>();

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'update', newSettings: Partial<ReaderSettings>): void
}>();

const { t } = useI18n();

const THEMES: { id: ReaderTheme, labelKey: string, bg: string, text: string }[] = [
  { id: 'white', labelKey: 'novelReader.themeWhite', bg: '#f7f7f8', text: '#2c2c2c' },
  { id: 'parchment', labelKey: 'novelReader.themeParchment', bg: '#f6f1e7', text: '#3b3024' },
  { id: 'green', labelKey: 'novelReader.themeGreen', bg: '#dcead5', text: '#24382c' },
  { id: 'night', labelKey: 'novelReader.themeNight', bg: '#222225', text: '#b5b5ba' },
  { id: 'dark', labelKey: 'novelReader.themeDark', bg: '#000000', text: '#8a8a8e' },
];

const FONTS: { id: ReaderFontFamily, labelKey: string }[] = [
  { id: 'sans', labelKey: 'novelReader.fontSans' },
  { id: 'serif', labelKey: 'novelReader.fontSerif' },
  { id: 'kaiti', labelKey: 'novelReader.fontKaiti' },
];

const LINE_HEIGHTS: { value: number, labelKey: string }[] = [
  { value: 1.5, labelKey: 'novelReader.lineHeightTight' },
  { value: 1.8, labelKey: 'novelReader.lineHeightNormal' },
  { value: 2.2, labelKey: 'novelReader.lineHeightLoose' },
];

function changeFontSize(delta: number) {
  const next = Math.max(14, Math.min(32, props.settings.fontSize + delta));
  emit('update', { fontSize: next });
}

function setTheme(theme: ReaderTheme) {
  emit('update', { theme });
}

function setFont(fontFamily: ReaderFontFamily) {
  emit('update', { fontFamily });
}

function setLineHeight(lineHeight: number) {
  emit('update', { lineHeight });
}

function setPageMode(pageMode: ReaderPageMode) {
  emit('update', { pageMode });
}
</script>

<template>
  <Teleport to="body">
    <Transition name="panel-slide">
      <div v-if="visible" class="settings-backdrop" @click="emit('close')">
        <div class="settings-card" @click.stop>
          <!-- 1. 主题选择（微信读书经典 5 色环） -->
          <div class="setting-row">
            <div class="row-label">
              {{ t('novelReader.theme') }}
            </div>
            <div class="theme-list">
              <button
                v-for="item in THEMES"
                :key="item.id"
                class="theme-color-btn"
                :class="{ active: settings.theme === item.id }"
                :style="{ background: item.bg, color: item.text }"
                :title="t(item.labelKey)"
                @click="setTheme(item.id)"
              >
                <span class="theme-preview-char">文</span>
              </button>
            </div>
          </div>

          <!-- 2. 字号调节 -->
          <div class="setting-row">
            <div class="row-label">
              {{ t('novelReader.fontSize') }}
            </div>
            <div class="font-size-ctrl">
              <button class="ctrl-btn" :disabled="settings.fontSize <= 14" @click="changeFontSize(-1)">
                <Minus :size="14" />
                <span class="btn-text">A-</span>
              </button>
              <span class="size-display">{{ settings.fontSize }}px</span>
              <button class="ctrl-btn" :disabled="settings.fontSize >= 32" @click="changeFontSize(1)">
                <Plus :size="14" />
                <span class="btn-text">A+</span>
              </button>
            </div>
          </div>

          <!-- 3. 字体族切换 -->
          <div class="setting-row">
            <div class="row-label">
              {{ t('novelReader.font') }}
            </div>
            <div class="segmented-ctrl">
              <button
                v-for="f in FONTS"
                :key="f.id"
                class="segment-btn"
                :class="{ active: settings.fontFamily === f.id }"
                @click="setFont(f.id)"
              >
                {{ t(f.labelKey) }}
              </button>
            </div>
          </div>

          <!-- 4. 行间距 -->
          <div class="setting-row">
            <div class="row-label">
              {{ t('novelReader.lineHeight') }}
            </div>
            <div class="segmented-ctrl">
              <button
                v-for="lh in LINE_HEIGHTS"
                :key="lh.value"
                class="segment-btn"
                :class="{ active: Math.abs(settings.lineHeight - lh.value) < 0.1 }"
                @click="setLineHeight(lh.value)"
              >
                {{ t(lh.labelKey) }}
              </button>
            </div>
          </div>

          <!-- 5. 翻页模式 -->
          <div class="setting-row">
            <div class="row-label">
              {{ t('novelReader.pageMode') }}
            </div>
            <div class="segmented-ctrl">
              <button
                class="segment-btn"
                :class="{ active: settings.pageMode === 'page' }"
                @click="setPageMode('page')"
              >
                <AlignJustify :size="12" class="btn-icon" />
                {{ t('novelReader.pageModePage') }}
              </button>
              <button
                class="segment-btn"
                :class="{ active: settings.pageMode === 'scroll' }"
                @click="setPageMode('scroll')"
              >
                <ScrollText :size="12" class="btn-icon" />
                {{ t('novelReader.pageModeScroll') }}
              </button>
            </div>
          </div>

          <!-- 6. 沉浸式标题栏（自动隐藏） -->
          <div class="setting-row">
            <div class="row-label">
              {{ t('novelReader.immersiveHeader') }}
            </div>
            <div class="segmented-ctrl">
              <button
                class="segment-btn"
                :class="{ active: settings.autoHideHeader }"
                @click="emit('update', { autoHideHeader: true })"
              >
                <EyeOff :size="12" class="btn-icon" />
                {{ t('novelReader.autoHide') }}
              </button>
              <button
                class="segment-btn"
                :class="{ active: !settings.autoHideHeader }"
                @click="emit('update', { autoHideHeader: false })"
              >
                <Eye :size="12" class="btn-icon" />
                {{ t('novelReader.alwaysShow') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.settings-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.25);
  backdrop-filter: blur(2px);
  z-index: 1000;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.settings-card {
  width: 420px;
  margin-bottom: 24px;
  background: var(--color-bg-primary);
  border: 0.5px solid var(--color-separator);
  border-radius: var(--radius-xl);
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.2);
  padding: 18px 22px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.panel-slide-enter-active,
.panel-slide-leave-active {
  transition: all var(--duration-slow) cubic-bezier(0.16, 1, 0.3, 1);
}

.panel-slide-enter-from,
.panel-slide-leave-to {
  opacity: 0;
  transform: translateY(20px);
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.row-label {
  font-size: var(--text-base);
  color: var(--color-text-secondary);
  font-weight: 500;
  flex-shrink: 0;
}

.theme-list {
  display: flex;
  align-items: center;
  gap: 10px;
}

.theme-color-btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 2px solid transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.15);
  transition: all var(--duration-normal) ease;
}

.theme-color-btn:hover {
  transform: scale(1.08);
}

.theme-color-btn.active {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px var(--color-accent);
}

.theme-preview-char {
  font-size: var(--text-base);
  font-weight: 600;
}

.font-size-ctrl {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--color-bg-secondary);
  padding: 3px 6px;
  border-radius: var(--radius-md);
}

.ctrl-btn {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  border: none;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: 600;
  cursor: pointer;
  transition: all 0.12s;
}

.ctrl-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.ctrl-btn:not(:disabled):hover {
  background: var(--color-accent);
  color: var(--color-on-accent);
}

.size-display {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
  min-width: 36px;
  text-align: center;
}

.segmented-ctrl {
  display: flex;
  align-items: center;
  background: var(--color-bg-secondary);
  padding: 2px;
  border-radius: var(--radius-md);
}

.segment-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  border-radius: var(--radius-sm);
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  cursor: pointer;
  transition: all 0.12s;
}

.segment-btn.active {
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.btn-icon {
  flex-shrink: 0;
}
</style>
