<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { AppSelectOption } from '@/components/common/AppSelect.vue';
import { invoke } from '@tauri-apps/api/core';
import { Globe, Keyboard, MonitorSmartphone, Settings } from 'lucide-vue-next';
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const settingsStore = useSettingsStore();

/** 系统已启用键盘输入源 */
interface KeyboardSource {
  id: string
  name: string
}

const keyboardSources = ref<KeyboardSource[]>([]);

/** 界面语言下拉选项 */
const languageOptions = computed<AppSelectOption[]>(() => [
  { value: 'zh-CN', label: t('settings.general.languageZh') },
  { value: 'en-US', label: t('settings.general.languageEn') },
]);

/** 强制键盘下拉：默认不切换 + 系统输入源 */
const forceKeyboardOptions = computed<AppSelectOption[]>(() => [
  { value: '', label: t('settings.general.forceKeyboardDefault') },
  ...keyboardSources.value.map(s => ({ value: s.id, label: s.name })),
]);

/** 更新语言设置 */
async function updateLanguage(lang: string) {
  try {
    await settingsStore.updateSetting('language', lang);
  }
  catch (e) {
    logger.error('settings', '更新语言失败', e);
  }
}

/** 更新强制键盘设置 */
async function updateForceKeyboard(value: string) {
  try {
    await settingsStore.updateSetting('force_keyboard', value);
  }
  catch (e) {
    logger.error('settings', '更新强制键盘失败', e);
  }
}

/** 加载系统键盘输入源列表 */
async function loadKeyboardSources() {
  try {
    keyboardSources.value = await invoke<KeyboardSource[]>('list_keyboard_sources');
  }
  catch (e) {
    logger.warn('settings', '加载键盘输入源失败', e);
    keyboardSources.value = [];
  }
}

onMounted(() => {
  void loadKeyboardSources();
});
</script>

<template>
  <section class="settings-section">
    <div class="section-header">
      <Settings :size="20" class="section-header-icon" />
      <div>
        <h2 class="section-title">
          {{ $t('settings.general.title') }}
        </h2>
        <p class="section-desc">
          {{ $t('settings.general.desc') }}
        </p>
      </div>
    </div>

    <div class="setting-group">
      <div class="setting-row">
        <div class="setting-info">
          <Globe :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.general.language') }}</span>
            <span class="setting-desc">{{ $t('settings.general.languageDesc') }}</span>
          </div>
        </div>
        <AppSelect
          :model-value="settingsStore.language"
          :options="languageOptions"
          @change="updateLanguage(String($event))"
        />
      </div>

      <div class="setting-row">
        <div class="setting-info">
          <Keyboard :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.general.forceKeyboard') }}</span>
            <span class="setting-desc">{{ $t('settings.general.forceKeyboardDesc') }}</span>
          </div>
        </div>
        <AppSelect
          :model-value="settingsStore.forceKeyboard"
          :options="forceKeyboardOptions"
          :menu-width="220"
          @change="updateForceKeyboard(String($event))"
        />
      </div>

      <div class="setting-row">
        <div class="setting-info">
          <MonitorSmartphone :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.general.startupBehavior') }}</span>
            <span class="setting-desc">{{ $t('settings.general.startupDesc') }}</span>
          </div>
        </div>
        <label class="toggle">
          <input type="checkbox" checked disabled>
          <span class="toggle-slider" />
        </label>
      </div>
    </div>
  </section>
</template>

<style scoped>
@import './settings-section-shared.css';
</style>
