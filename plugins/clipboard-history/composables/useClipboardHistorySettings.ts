// @author ixxxxoooo
// 剪贴板历史 — 设置面板状态与选项

import type { AppSelectOption } from '@/components/common/AppSelect.vue';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useSettingsStore } from '@/stores/settings';

export function useClipboardHistorySettings() {
  const { t } = useI18n();
  const settingsStore = useSettingsStore();

  /** 是否显示设置面板 */
  const showSettingsPanel = ref(false);

  /** 历史条数下拉选项 */
  const historyLimitOptions = computed<AppSelectOption[]>(() => [
    { value: 25, label: t('clipboard.settingsPanel.limitItems', { n: 25 }) },
    { value: 50, label: t('clipboard.settingsPanel.limitItems', { n: 50 }) },
    { value: 100, label: t('clipboard.settingsPanel.limitItems', { n: 100 }) },
    { value: 200, label: t('clipboard.settingsPanel.limitItems', { n: 200 }) },
    { value: 500, label: t('clipboard.settingsPanel.limitItems', { n: 500 }) },
  ]);

  return {
    showSettingsPanel,
    historyLimitOptions,
    settingsStore,
  };
}
