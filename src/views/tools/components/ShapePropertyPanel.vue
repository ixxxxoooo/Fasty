<!-- @author ixxxxoooo -->
<!-- 截图编辑器 — 浮动工具属性面板（按当前工具显示相关配置） -->
<script setup lang="ts">
import type { MosaicMode, Tool } from '../types';
import { computed } from 'vue';
import AppSelect from '@/components/common/AppSelect.vue';

const currentTool = defineModel<Tool>('currentTool', { required: true });
const currentColor = defineModel<string>('currentColor', { required: true });
const currentFill = defineModel<string>('currentFill', { required: true });
const currentFillAlpha = defineModel<number>('currentFillAlpha', { required: true });
const currentArrowSize = defineModel<number>('currentArrowSize', { required: true });
const currentFontSize = defineModel<number>('currentFontSize', { required: true });
const currentFontFamily = defineModel<string>('currentFontFamily', { required: true });
const currentTextBackground = defineModel<string>('currentTextBackground', { required: true });
const currentHighlightAlpha = defineModel<number>('currentHighlightAlpha', { required: true });
const currentMosaicMode = defineModel<MosaicMode>('currentMosaicMode', { required: true });
const currentMosaicBlockSize = defineModel<number>('currentMosaicBlockSize', { required: true });

const visible = computed(() => currentTool.value !== 'select');

const fillAlphaOptions = [0.2, 0.4, 0.6, 0.8, 1].map(v => ({ value: v, label: `${Math.round(v * 100)}%` }));
const arrowSizeOptions = [2, 3, 4, 5, 6].map(v => ({ value: v, label: String(v) }));
const fontSizeOptions = [12, 14, 16, 20, 24, 32].map(v => ({ value: v, label: `${v}px` }));
const highlightAlphaOptions = [0.15, 0.25, 0.35, 0.5, 0.7].map(v => ({ value: v, label: `${Math.round(v * 100)}%` }));
const fontFamilyOptions = [
  { value: '-apple-system, system-ui, sans-serif', label: 'System' },
  { value: 'Georgia, serif', label: 'Serif' },
  { value: 'Courier New, monospace', label: 'Mono' },
];
const mosaicModeOptions = [
  { value: 'block' as MosaicMode, label: 'Mosaic' },
  { value: 'blur' as MosaicMode, label: 'Blur' },
];
const mosaicSizeOptions = [8, 12, 16, 24, 32].map(v => ({ value: v, label: `${v}px` }));

function toggleFill(): void {
  if (currentFill.value) {
    currentFill.value = '';
    return;
  }
  currentFill.value = currentColor.value || '#000000';
}
</script>

<template>
  <div v-if="visible" class="prop-panel">
    <!-- 矩形 / 椭圆：填充 -->
    <template v-if="currentTool === 'rect' || currentTool === 'circle'">
      <div class="prop-row">
        <span class="p-label">{{ $t('screenshotEditor.props.fill') }}</span>
        <button class="p-btn" :class="{ active: !!currentFill }" @click="toggleFill">
          {{ currentFill ? $t('screenshotEditor.props.filled') : $t('screenshotEditor.props.none') }}
        </button>
        <AppSelect
          v-model="currentFillAlpha"
          :options="fillAlphaOptions"
          size="sm"
          :menu-width="60"
          :disabled="!currentFill"
          :title="$t('screenshotEditor.props.fillAlpha')"
        />
      </div>
    </template>

    <!-- 箭头：头部大小 -->
    <div v-else-if="currentTool === 'arrow'" class="prop-row">
      <span class="p-label">{{ $t('screenshotEditor.props.arrowSize') }}</span>
      <AppSelect v-model="currentArrowSize" :options="arrowSizeOptions" size="sm" :menu-width="60" />
    </div>

    <!-- 文字：字号 / 字体 / 背景 -->
    <div v-else-if="currentTool === 'text'" class="prop-row stack">
      <div class="row-inline">
        <span class="p-label">{{ $t('screenshotEditor.props.fontSize') }}</span>
        <AppSelect v-model="currentFontSize" :options="fontSizeOptions" size="sm" :menu-width="64" />
      </div>
      <div class="row-inline">
        <span class="p-label">{{ $t('screenshotEditor.props.fontFamily') }}</span>
        <AppSelect v-model="currentFontFamily" :options="fontFamilyOptions" size="sm" :menu-width="84" />
      </div>
      <div class="row-inline">
        <span class="p-label">{{ $t('screenshotEditor.props.textBackground') }}</span>
        <button
          class="p-btn"
          :class="{ active: !!currentTextBackground }"
          @click="currentTextBackground = currentTextBackground ? '' : '#000000'"
        >
          {{ currentTextBackground ? $t('screenshotEditor.props.on') : $t('screenshotEditor.props.off') }}
        </button>
      </div>
    </div>

    <!-- 高亮：透明度 -->
    <div v-else-if="currentTool === 'highlight'" class="prop-row">
      <span class="p-label">{{ $t('screenshotEditor.props.highlightAlpha') }}</span>
      <AppSelect v-model="currentHighlightAlpha" :options="highlightAlphaOptions" size="sm" :menu-width="60" />
    </div>

    <!-- 马赛克：模式 / 块大小 -->
    <div v-else-if="currentTool === 'mosaic'" class="prop-row stack">
      <div class="row-inline">
        <span class="p-label">{{ $t('screenshotEditor.props.mosaicMode') }}</span>
        <AppSelect v-model="currentMosaicMode" :options="mosaicModeOptions" size="sm" :menu-width="72" />
      </div>
      <div class="row-inline">
        <span class="p-label">{{ $t('screenshotEditor.props.mosaicSize') }}</span>
        <AppSelect v-model="currentMosaicBlockSize" :options="mosaicSizeOptions" size="sm" :menu-width="60" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.prop-panel {
  position: fixed;
  right: 12px;
  bottom: 52px;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-tertiary);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-md);
}

.prop-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.prop-row.stack {
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
}

.row-inline {
  display: flex;
  align-items: center;
  gap: 8px;
}

.p-label {
  font-size: 11px;
  color: var(--text-secondary);
  white-space: nowrap;
}

.p-btn {
  height: 26px;
  padding: 0 10px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-primary);
  font-size: 12px;
  cursor: pointer;
}

.p-btn:hover {
  background: var(--color-bg-tertiary-hover, var(--color-bg-quaternary));
}

.p-btn.active {
  background: color-mix(in srgb, var(--color-accent) 14%, transparent);
  color: var(--color-accent);
}
</style>
