// @author ixxxxoooo
// 截图历史设置与清理

import type { Ref } from 'vue';
import type { AfterCaptureMode, EditorPlacement, ScreenshotRecord } from '../types';
import { invoke } from '@tauri-apps/api/core';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { logger } from '@/utils/logger';
import {
  AFTER_CAPTURE_DEFAULT,
  AFTER_CAPTURE_KEY,
  EDITOR_PLACEMENT_DEFAULT,
  EDITOR_PLACEMENT_KEY,
  parseAfterCaptureMode,
  parseEditorPlacement,
} from '../types';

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
  const editorPlacement = ref<EditorPlacement>(EDITOR_PLACEMENT_DEFAULT);

  const afterCaptureOptions = computed(() => [
    { value: 'overlay', label: t('screenshot.afterCaptureOverlay') },
    { value: 'editor', label: t('screenshot.afterCaptureEditor') },
    { value: 'clipboard', label: t('screenshot.afterCaptureClipboard') },
  ]);

  const editorPlacementOptions = computed(() => [
    { value: 'center', label: t('screenshot.editorPlacementCenter') },
    { value: 'inplace', label: t('screenshot.editorPlacementInplace') },
  ]);

  async function loadSettings(): Promise<void> {
    try {
      const days = await invoke<string | null>('db_get', { pluginId: 'screenshot', key: 'history_days' });
      if (days)
        historyDays.value = Number.parseInt(days, 10) || 30;
    }
    catch (e) {
      logger.warn('screenshot', '加载历史保留天数设置失败', e);
    }
    try {
      const mode = await invoke<string | null>('db_get', {
        pluginId: 'screenshot',
        key: AFTER_CAPTURE_KEY,
      });
      afterCapture.value = parseAfterCaptureMode(mode);
    }
    catch (e) {
      logger.warn('screenshot', '加载截图后行为设置失败', e);
    }
    try {
      const placement = await invoke<string | null>('db_get', {
        pluginId: 'screenshot',
        key: EDITOR_PLACEMENT_KEY,
      });
      editorPlacement.value = parseEditorPlacement(placement);
    }
    catch (e) {
      logger.warn('screenshot', '加载编辑器位置设置失败', e);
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

  async function saveAfterCapture(value?: string | number): Promise<void> {
    if (typeof value === 'string')
      afterCapture.value = parseAfterCaptureMode(value);
    try {
      await invoke('db_put', {
        pluginId: 'screenshot',
        key: AFTER_CAPTURE_KEY,
        value: afterCapture.value,
      });
    }
    catch (e) {
      logger.warn('screenshot', '保存截图后行为设置失败', e);
    }
  }

  async function saveEditorPlacement(value?: string | number): Promise<void> {
    if (typeof value === 'string')
      editorPlacement.value = parseEditorPlacement(value);
    try {
      await invoke('db_put', {
        pluginId: 'screenshot',
        key: EDITOR_PLACEMENT_KEY,
        value: editorPlacement.value,
      });
    }
    catch (e) {
      logger.warn('screenshot', '保存编辑器位置设置失败', e);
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
    afterCapture,
    afterCaptureOptions,
    editorPlacement,
    editorPlacementOptions,
    loadSettings,
    saveHistoryDays,
    saveAfterCapture,
    saveEditorPlacement,
    clearHistory,
  };
}
