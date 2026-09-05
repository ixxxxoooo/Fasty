// @author ygw
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { getAllSettings, setSetting } from '@/services/tauri';

export type ThemeMode = 'light' | 'dark' | 'system';

export const useSettingsStore = defineStore('settings', () => {
  const theme = ref<ThemeMode>('system');
  const language = ref('zh-CN');
  const compactMode = ref(false);
  const clipboardEnabled = ref(true);
  const clipboardLimit = ref(50);
  const isLoading = ref(false);
  const isLoaded = ref(false);

  /** 从后端加载所有设置 */
  async function loadSettings() {
    isLoading.value = true;
    try {
      const settings = await getAllSettings();
      for (const item of settings) {
        applySetting(item.key, item.value);
      }
      isLoaded.value = true;
    } catch (e) {
      console.error('加载设置失败:', e);
    } finally {
      isLoading.value = false;
    }
  }

  /**
   * 应用单个设置值到本地状态
   * @param key 设置键
   * @param value 设置值
   */
  function applySetting(key: string, value: string) {
    switch (key) {
      case 'theme':
        theme.value = value as ThemeMode;
        break;
      case 'language':
        language.value = value;
        break;
      case 'compact_mode':
        compactMode.value = value === 'true';
        break;
      case 'clipboard_enabled':
        clipboardEnabled.value = value === 'true';
        break;
      case 'clipboard_limit':
        clipboardLimit.value = parseInt(value, 10) || 50;
        break;
    }
  }

  /**
   * 更新设置并持久化
   * @param key 设置键
   * @param value 设置值
   */
  async function updateSetting(key: string, value: string) {
    await setSetting(key, value);
    applySetting(key, value);
  }

  return {
    theme,
    language,
    compactMode,
    clipboardEnabled,
    clipboardLimit,
    isLoading,
    isLoaded,
    loadSettings,
    updateSetting,
  };
});
