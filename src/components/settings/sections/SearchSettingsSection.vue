<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { AppSelectOption } from '@/components/common/AppSelect.vue';
import { CircleHelp, ClipboardPaste, Eraser, Eye, Search } from 'lucide-vue-next';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { useSettingsStore } from '@/stores/settings';

const { t } = useI18n();
const settingsStore = useSettingsStore();

/** 自动粘贴选项 */
const autoPasteOptions = computed<AppSelectOption[]>(() => [
  { value: 'off', label: t('settings.search.optionOff') },
  { value: '5000', label: t('settings.search.autoPasteWithin5s') },
  { value: '10000', label: t('settings.search.autoPasteWithin10s') },
  { value: '30000', label: t('settings.search.autoPasteWithin30s') },
  { value: '60000', label: t('settings.search.autoPasteWithin1m') },
]);

/** 自动清空选项 */
const autoClearOptions = computed<AppSelectOption[]>(() => [
  { value: 'off', label: t('settings.search.optionOff') },
  { value: '0', label: t('settings.search.optionImmediately') },
  { value: '60000', label: t('settings.search.autoClearAfter1m') },
  { value: '180000', label: t('settings.search.autoClearAfter3m') },
  { value: '300000', label: t('settings.search.autoClearAfter5m') },
  { value: '600000', label: t('settings.search.autoClearAfter10m') },
]);
</script>

<template>
  <section class="settings-section">
    <div class="section-header">
      <Search :size="20" class="section-header-icon" />
      <div>
        <h2 class="section-title">
          {{ $t('settings.search.title') }}
        </h2>
        <p class="section-desc">
          {{ $t('settings.search.desc') }}
        </p>
      </div>
    </div>

    <div class="setting-group">
      <div class="setting-row">
        <div class="setting-info">
          <Eye :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.search.fileSearch') }}</span>
            <span class="setting-desc">{{ $t('settings.search.fileSearchDesc') }}</span>
          </div>
        </div>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="settingsStore.fileSearchEnabled"
            @change="
              settingsStore.updateSetting(
                'file_search_enabled',
                ($event.target as HTMLInputElement).checked ? 'true' : 'false',
              )
            "
          >
          <span class="toggle-slider" />
        </label>
      </div>

      <div class="setting-row">
        <div class="setting-info">
          <ClipboardPaste :size="16" class="setting-row-icon" />
          <div class="setting-label-with-tip">
            <span class="setting-label">{{ $t('settings.search.autoPaste') }}</span>
            <span class="setting-help" tabindex="0">
              <CircleHelp :size="14" />
              <span class="setting-help-tip" role="tooltip">{{ $t('settings.search.autoPasteTip') }}</span>
            </span>
          </div>
        </div>
        <AppSelect
          :model-value="settingsStore.autoPasteSearch"
          :options="autoPasteOptions"
          size="sm"
          @change="settingsStore.updateSetting('auto_paste_search', String($event))"
        />
      </div>

      <div class="setting-row">
        <div class="setting-info">
          <Eraser :size="16" class="setting-row-icon" />
          <div class="setting-label-with-tip">
            <span class="setting-label">{{ $t('settings.search.autoClear') }}</span>
            <span class="setting-help" tabindex="0">
              <CircleHelp :size="14" />
              <span class="setting-help-tip" role="tooltip">{{ $t('settings.search.autoClearTip') }}</span>
            </span>
          </div>
        </div>
        <AppSelect
          :model-value="settingsStore.autoClearSearch"
          :options="autoClearOptions"
          size="sm"
          @change="settingsStore.updateSetting('auto_clear_search', String($event))"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
@import './settings-section-shared.css';

.setting-label-with-tip {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.setting-help {
  position: relative;
  display: inline-flex;
  align-items: center;
  color: var(--color-text-tertiary);
  cursor: default;
  flex-shrink: 0;
}

.setting-help:hover,
.setting-help:focus-visible {
  color: var(--color-text-secondary);
  outline: none;
}

.setting-help-tip {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 8px);
  transform: translateX(-50%);
  width: max-content;
  max-width: 280px;
  padding: 8px 10px;
  border-radius: var(--radius-md, 8px);
  background: color-mix(in srgb, var(--color-text-primary) 92%, transparent);
  color: var(--color-bg-primary);
  font-size: var(--text-sm);
  font-weight: 400;
  line-height: 1.4;
  white-space: normal;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.12s ease;
  z-index: 20;
}

.setting-help:hover .setting-help-tip,
.setting-help:focus-visible .setting-help-tip {
  opacity: 1;
}
</style>
