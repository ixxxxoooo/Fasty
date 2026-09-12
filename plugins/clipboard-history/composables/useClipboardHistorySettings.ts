// @author ixxxxoooo
// 剪贴板历史 — 设置面板状态与选项（fasty.settings，不依赖全局 store）

import type { AppSelectOption } from '@/components/common/AppSelect.vue';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

export function useClipboardHistorySettings() {
  const { t } = useI18n();

  const showSettingsPanel = ref(false);
  const clipboardEnabled = ref(true);
  const clipboardRetention = ref<'count' | 'days'>('count');
  const clipboardLimit = ref(50);

  let settingUnlisten: (() => void) | null = null;

  /** 历史条数下拉选项 */
  const historyLimitOptions = computed<AppSelectOption[]>(() => [
    { value: 25, label: t('clipboard.settingsPanel.limitItems', { n: 25 }) },
    { value: 50, label: t('clipboard.settingsPanel.limitItems', { n: 50 }) },
    { value: 100, label: t('clipboard.settingsPanel.limitItems', { n: 100 }) },
    { value: 200, label: t('clipboard.settingsPanel.limitItems', { n: 200 }) },
    { value: 500, label: t('clipboard.settingsPanel.limitItems', { n: 500 }) },
  ]);

  function applyLocalSetting(key: string, value: string): void {
    switch (key) {
      case 'clipboard_enabled':
        clipboardEnabled.value = value === 'true';
        break;
      case 'clipboard_retention':
        clipboardRetention.value = value === 'days' ? 'days' : 'count';
        break;
      case 'clipboard_limit': {
        const parsed = Number.parseInt(value, 10);
        clipboardLimit.value = Number.isFinite(parsed) && parsed > 0 ? parsed : 50;
        break;
      }
    }
  }

  async function loadSettings(): Promise<void> {
    try {
      const [enabled, retention, limit] = await Promise.all([
        fasty.settings.get('clipboard_enabled'),
        fasty.settings.get('clipboard_retention'),
        fasty.settings.get('clipboard_limit'),
      ]);
      if (enabled !== null && enabled !== undefined)
        applyLocalSetting('clipboard_enabled', enabled);
      if (retention !== null && retention !== undefined)
        applyLocalSetting('clipboard_retention', retention);
      if (limit !== null && limit !== undefined)
        applyLocalSetting('clipboard_limit', limit);
    }
    catch (e: unknown) {
      logger.warn('clipboard', '加载剪贴板设置失败', e);
    }
  }

  async function updateSetting(key: string, value: string): Promise<void> {
    try {
      await fasty.settings.set(key, value);
      applyLocalSetting(key, value);
    }
    catch (e: unknown) {
      logger.error('clipboard', '保存剪贴板设置失败', e);
    }
  }

  onMounted(async () => {
    await loadSettings();
    try {
      settingUnlisten = await fasty.onSettingChanged(({ key, value }) => {
        if (key === 'clipboard_enabled' || key === 'clipboard_retention' || key === 'clipboard_limit')
          applyLocalSetting(key, value);
      });
    }
    catch (e: unknown) {
      logger.debug('clipboard', '监听剪贴板设置变更失败', e);
    }
  });

  onUnmounted(() => {
    settingUnlisten?.();
  });

  return {
    showSettingsPanel,
    historyLimitOptions,
    clipboardEnabled,
    clipboardRetention,
    clipboardLimit,
    updateSetting,
  };
}
