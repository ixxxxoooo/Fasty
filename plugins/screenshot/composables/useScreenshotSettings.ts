// @author ixxxxoooo
// 截图历史设置与清理

import type { Ref } from 'vue';
import type { AfterCaptureMode, ScreenshotRecord } from '../types';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { createPluginDatabase, fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { AFTER_CAPTURE_DEFAULT, AFTER_CAPTURE_KEY, parseAfterCaptureMode } from '../types';

const database = createPluginDatabase('screenshot');

export interface UseScreenshotSettingsOptions {
  history: Ref<ScreenshotRecord[]>
  previewRecord: Ref<ScreenshotRecord | null>
  selectedIdx: Ref<number>
}

export function useScreenshotSettings(options: UseScreenshotSettingsOptions) {
  const { history, previewRecord, selectedIdx } = options;
  const { t } = useI18n();
  const showSettings = ref(false);
  const historyDays = ref(30);
  const afterCapture = ref<AfterCaptureMode>(AFTER_CAPTURE_DEFAULT);

  const afterCaptureOptions = computed(() => [
    { value: 'overlay', label: t('screenshot.afterCaptureOverlay') },
    { value: 'clipboard', label: t('screenshot.afterCaptureClipboard') },
  ]);

  async function loadSettings(): Promise<void> {
    try {
      const days = (await database.get('history_days')) as string | null;
      if (days)
        historyDays.value = Number.parseInt(days, 10) || 30;
    }
    catch (e: unknown) {
      logger.warn('screenshot', '加载历史保留天数设置失败', e);
    }
    try {
      const mode = (await database.get(AFTER_CAPTURE_KEY)) as string | null;
      afterCapture.value = parseAfterCaptureMode(mode);
    }
    catch (e: unknown) {
      logger.warn('screenshot', '加载截图后行为设置失败', e);
    }
    // 打开插件就按保留天数清一次，设置才有实际作用
    await pruneHistory();
  }

  async function saveHistoryDays(): Promise<void> {
    try {
      await database.put('history_days', String(historyDays.value));
    }
    catch (e: unknown) {
      logger.warn('screenshot', '保存历史保留天数设置失败', e);
    }
    await pruneHistory();
  }

  /**
   * 按保留天数清理历史（宿主负责删记录与文件）
   * 设置项不能只是「存下来」：加载与改设置时都真正裁剪一次。
   */
  async function pruneHistory(): Promise<void> {
    const days = Number.parseInt(String(historyDays.value), 10);
    if (!Number.isFinite(days) || days <= 0)
      return;
    try {
      const removed = (await fasty.screenshot.pruneHistory(days)) as number;
      if (removed > 0) {
        logger.info('screenshot', `按保留 ${days} 天清理了 ${removed} 条截图`);
        const records = (await fasty.screenshot.getHistory(50)) as ScreenshotRecord[];
        history.value = records;
        if (previewRecord.value && !records.some(r => r.id === previewRecord.value?.id)) {
          previewRecord.value = null;
          selectedIdx.value = -1;
        }
      }
    }
    catch (e: unknown) {
      logger.warn('screenshot', '清理过期截图失败', e);
    }
  }

  async function saveAfterCapture(value?: string | number): Promise<void> {
    if (typeof value === 'string')
      afterCapture.value = parseAfterCaptureMode(value);
    try {
      await database.put(AFTER_CAPTURE_KEY, afterCapture.value);
    }
    catch (e: unknown) {
      logger.warn('screenshot', '保存截图后行为设置失败', e);
    }
  }

  async function clearHistory(): Promise<void> {
    for (const r of history.value) {
      try {
        await fasty.screenshot.delete(r.id);
      }
      catch (e: unknown) {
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
    afterCapture,
    afterCaptureOptions,
    loadSettings,
    saveHistoryDays,
    pruneHistory,
    saveAfterCapture,
    clearHistory,
  };
}
