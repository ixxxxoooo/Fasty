<!-- @author ixxxxoooo -->
<!-- 便签设置弹窗浮层 -->
<script setup lang="ts">
import type { StickyNoteSettings } from '../constants';

const props = defineProps<{
  visible: boolean
  settings: StickyNoteSettings
}>();

const emit = defineEmits<{
  'update:settings': [settings: StickyNoteSettings]
}>();

function patchSettings(partial: Partial<StickyNoteSettings>) {
  emit('update:settings', { ...props.settings, ...partial });
}

function onOpacityInput(e: Event) {
  const value = Number((e.target as HTMLInputElement).value);
  patchSettings({ opacity: value });
}
</script>

<template>
  <div v-if="visible" class="settings-popover" @click.stop @mousedown.stop>
    <div class="settings-row-inline">
      <span class="settings-label">{{ $t('stickyNotes.autoHideHeader') }}</span>
      <button
        class="switch-btn"
        :class="{ active: settings.autoHideHeader }"
        @click="patchSettings({ autoHideHeader: !settings.autoHideHeader })"
      >
        <span class="switch-thumb" />
      </button>
    </div>

    <div class="settings-row">
      <span class="settings-label">{{ $t('stickyNotes.fontSize') }}</span>
      <div class="font-size-group">
        <button
          class="size-chip"
          :class="{ active: settings.fontSize === 'sm' }"
          @click="patchSettings({ fontSize: 'sm' })"
        >
          {{ $t('stickyNotes.fontSizeSm') }}
        </button>
        <button
          class="size-chip"
          :class="{ active: settings.fontSize === 'md' }"
          @click="patchSettings({ fontSize: 'md' })"
        >
          {{ $t('stickyNotes.fontSizeMd') }}
        </button>
        <button
          class="size-chip"
          :class="{ active: settings.fontSize === 'lg' }"
          @click="patchSettings({ fontSize: 'lg' })"
        >
          {{ $t('stickyNotes.fontSizeLg') }}
        </button>
        <button
          class="size-chip"
          :class="{ active: settings.fontSize === 'xl' }"
          @click="patchSettings({ fontSize: 'xl' })"
        >
          {{ $t('stickyNotes.fontSizeXl') }}
        </button>
      </div>
    </div>

    <div class="settings-row">
      <span class="settings-label">{{ $t('stickyNotes.opacity') }}</span>
      <div class="opacity-slider-wrap">
        <input
          :value="settings.opacity"
          type="range"
          min="75"
          max="100"
          step="5"
          class="opacity-slider"
          @input="onOpacityInput"
        >
        <span class="opacity-val">{{ settings.opacity }}%</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-popover {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 100;
  width: 210px;
  background: #ffffff;
  color: #1e293b;
  border-radius: var(--radius-md);
  padding: 8px;
  box-shadow:
    0 4px 16px rgba(0, 0, 0, 0.18),
    0 0 0 1px rgba(0, 0, 0, 0.08);
  -webkit-app-region: no-drag;
}

:global(.dark) .settings-popover {
  background: #1e232b;
  color: #f1f5f9;
  box-shadow:
    0 4px 16px rgba(0, 0, 0, 0.35),
    0 0 0 1px rgba(255, 255, 255, 0.1);
}

.settings-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 8px;
}

.settings-row-inline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.settings-label {
  font-size: var(--text-xs);
  font-weight: 500;
  opacity: 0.7;
}

.switch-btn {
  width: 28px;
  height: 16px;
  background: rgba(0, 0, 0, 0.15);
  border-radius: var(--radius-md);
  border: none;
  cursor: pointer;
  position: relative;
  transition: background var(--duration-normal) ease;
  padding: 0;
}

:global(.dark) .switch-btn {
  background: rgba(255, 255, 255, 0.2);
}

.switch-btn.active {
  background: #007aff;
}

.switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: white;
  transition: transform var(--duration-normal) ease;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
}

.switch-btn.active .switch-thumb {
  transform: translateX(12px);
}

.font-size-group {
  display: flex;
  background: rgba(0, 0, 0, 0.05);
  border-radius: 5px;
  padding: 2px;
  gap: 2px;
}

:global(.dark) .font-size-group {
  background: rgba(255, 255, 255, 0.08);
}

.size-chip {
  flex: 1;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 10.5px;
  padding: 3px 0;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.size-chip.active {
  background: #ffffff;
  color: #007aff;
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}

:global(.dark) .size-chip.active {
  background: #2a313d;
  color: #38bdf8;
}

.opacity-slider-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.opacity-slider {
  flex: 1;
  accent-color: #007aff;
  height: 4px;
}

.opacity-val {
  font-size: var(--text-xs);
  min-width: 32px;
  text-align: right;
  opacity: 0.8;
}
</style>
