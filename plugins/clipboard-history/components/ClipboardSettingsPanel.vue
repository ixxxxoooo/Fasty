<!-- @author ixxxxoooo -->
<!-- 剪贴板历史 — 设置面板 -->
<script setup lang="ts">
import type { AppSelectOption } from '@/components/common/AppSelect.vue';
import { ClipboardList, Settings, X } from 'lucide-vue-next';
import AppSelect from '@/components/common/AppSelect.vue';
import { useSettingsStore } from '@/stores/settings';

defineProps<{
  visible: boolean
  historyLimitOptions: AppSelectOption[]
}>();

const emit = defineEmits<{
  close: []
}>();

const settingsStore = useSettingsStore();
</script>

<template>
  <Transition name="settings-slide">
    <div v-if="visible" class="settings-overlay" @click.self="emit('close')">
      <div class="settings-panel">
        <div class="settings-panel-header">
          <h3 class="settings-panel-title">
            {{ $t('clipboard.settingsPanel.title') }}
          </h3>
          <button class="settings-panel-close" :title="$t('common.close')" @click="emit('close')">
            <X :size="14" />
          </button>
        </div>

        <div class="setting-group">
          <div class="setting-row">
            <div class="setting-info">
              <ClipboardList :size="16" class="setting-row-icon" />
              <div>
                <span class="setting-label">{{ $t('clipboard.settingsPanel.recordHistory') }}</span>
                <span class="setting-desc">{{ $t('clipboard.settingsPanel.recordHistoryDesc') }}</span>
              </div>
            </div>
            <label class="toggle">
              <input
                type="checkbox"
                :checked="settingsStore.clipboardEnabled"
                @change="
                  settingsStore.updateSetting(
                    'clipboard_enabled',
                    ($event.target as HTMLInputElement).checked ? 'true' : 'false',
                  )
                "
              >
              <span class="toggle-slider" />
            </label>
          </div>

          <div class="setting-row">
            <div class="setting-info">
              <Settings :size="16" class="setting-row-icon" />
              <div>
                <span class="setting-label">{{ $t('clipboard.settingsPanel.retention') }}</span>
                <span class="setting-desc">{{ $t('clipboard.settingsPanel.retentionStrategyDesc') }}</span>
              </div>
            </div>
            <div class="retention-radios">
              <label class="radio-opt">
                <input
                  type="radio"
                  name="clip-retention"
                  :checked="settingsStore.clipboardRetention === 'count'"
                  @change="settingsStore.updateSetting('clipboard_retention', 'count')"
                >
                {{ $t('clipboard.settingsPanel.countLimit') }}
              </label>
              <label class="radio-opt">
                <input
                  type="radio"
                  name="clip-retention"
                  :checked="settingsStore.clipboardRetention === 'days'"
                  @change="settingsStore.updateSetting('clipboard_retention', 'days')"
                >
                {{ $t('clipboard.settingsPanel.last30DaysShort') }}
              </label>
            </div>
          </div>

          <div v-if="settingsStore.clipboardRetention === 'count'" class="setting-row">
            <div class="setting-info">
              <Settings :size="16" class="setting-row-icon" />
              <div>
                <span class="setting-label">{{ $t('clipboard.settingsPanel.historyCount') }}</span>
                <span class="setting-desc">{{ $t('clipboard.settingsPanel.historyCountDesc') }}</span>
              </div>
            </div>
            <AppSelect
              :model-value="settingsStore.clipboardLimit"
              :options="historyLimitOptions"
              @change="settingsStore.updateSetting('clipboard_limit', String($event))"
            />
          </div>

          <div v-else class="setting-row">
            <div class="setting-info">
              <ClipboardList :size="16" class="setting-row-icon" />
              <div>
                <span class="setting-label">{{ $t('clipboard.settingsPanel.keepLast30Days') }}</span>
                <span class="setting-desc">{{ $t('clipboard.settingsPanel.keepLast30DaysDesc') }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
@import './ClipboardSettingsPanel.css';
</style>
