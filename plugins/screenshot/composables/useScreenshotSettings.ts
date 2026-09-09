// @author ixxxxoooo
// 截图历史设置与清理

import type { Ref } from 'vue';
import type { ScreenshotRecord } from '../types';
import { invoke } from '@tauri-apps/api/core';
import { ref } from 'vue';
import { logger } from '@/utils/logger';

export interface UseScreenshotSettingsOptions {
  history: Ref<ScreenshotRecord[]>
  previewRecord: Ref<ScreenshotRecord | null>
  selectedIdx: Ref<number>
}

export function useScreenshotSettings(options: UseScreenshotSettingsOptions) {
  const { history, previewRecord, selectedIdx } = options;
  const showSettings = ref(false);
  const historyDays = ref(30);

  async function loadSettings(): Promise<void> {
    try {
      const val = await invoke<string | null>('db_get', { pluginId: 'screenshot', key: 'history_days' });
      if (val)
        historyDays.value = parseInt(val) || 30;
    }
    catch (e) {
      logger.warn('screenshot', '加载历史保留天数设置失败', e);
    }
  }

  async function saveHistoryDays(): Promise<void> {
    try {
      await invoke('db_put', { pluginId: 'screenshot', key: 'history_days', value: String(historyDays.value) });
    }
    catch (e) {
      logger.warn('screenshot', '保存历史保留天数设置失败', e);
    }
  }

  async function clearHistory(): Promise<void> {
    for (const r of history.value) {
      try {
        await invoke('delete_screenshot', { id: r.id });
      }
      catch (e) {
        logger.warn('screenshot', '删除截图记录失败', e);
      }
    }
    history.value = [];
    previewRecord.value = null;
    selectedIdx.value = -1;
  }

  return {
    showSettings,
    historyDays,
    loadSettings,
    saveHistoryDays,
    clearHistory,
  };
}
