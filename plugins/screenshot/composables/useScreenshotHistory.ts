// @author ixxxxoooo
// 截图历史记录：加载、预览、选中与删除

import type { Ref } from 'vue';
import type { ScreenshotRecord } from '../types';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { nextTick, onUnmounted, ref, shallowRef } from 'vue';
import { logger } from '@/utils/logger';

export function useScreenshotHistory() {
  const history = shallowRef<ScreenshotRecord[]>([]);
  let previewSequence = 0;
  let historySequence = 0;
  let disposed = false;
  onUnmounted(() => {
    disposed = true;
    previewSequence++;
    historySequence++;
  });
  const previewRecord = ref<ScreenshotRecord | null>(null);
  const previewDataUrl = ref('');
  const isLoadingPreview = ref(false);
  /** 当前键盘选中的历史索引 */
  const selectedIdx = ref(-1);
  const historyListRef = ref<HTMLDivElement | null>(null);

  async function loadHistory(): Promise<void> {
    const request = ++historySequence;
    try {
      const records = await invoke<ScreenshotRecord[]>('get_screenshot_history', { limit: 50 });
      if (!disposed && request === historySequence)
        history.value = records;
    }
    catch (e) {
      logger.error('screenshot', '加载历史记录失败', e);
    }
  }

  async function deleteRecord(id: string, e: Event): Promise<void> {
    e.stopPropagation();
    try {
      await invoke('delete_screenshot', { id });
      history.value = history.value.filter(r => r.id !== id);
      if (previewRecord.value?.id === id) {
        previewSequence++;
        previewRecord.value = null;
        previewDataUrl.value = '';
      }
      if (selectedIdx.value >= history.value.length)
        selectedIdx.value = history.value.length - 1;
    }
    catch (e) {
      logger.error('screenshot', '删除记录失败', e);
    }
  }

  async function showPreview(record: ScreenshotRecord): Promise<void> {
    const request = ++previewSequence;
    previewRecord.value = record;
    isLoadingPreview.value = true;
    try {
      const url = convertFileSrc(record.path);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!disposed && request === previewSequence)
        previewDataUrl.value = url;
    }
    catch (e: unknown) {
      logger.debug('screenshot', '读取原图失败，降级缩略图预览', e);
      if (!disposed && request === previewSequence)
        previewDataUrl.value = `data:image/png;base64,${record.thumbnail}`;
    }
    finally {
      if (!disposed && request === previewSequence)
        isLoadingPreview.value = false;
    }
  }

  /** 选中某项历史并预览 */
  function selectAndPreview(idx: number): void {
    if (idx < 0 || idx >= history.value.length)
      return;
    selectedIdx.value = idx;
    void showPreview(history.value[idx]);
    scrollToSelected();
  }

  /** 确保选中项在可视区域内 */
  function scrollToSelected(): void {
    nextTick(() => {
      const list = historyListRef.value;
      if (!list)
        return;
      const item = list.children[selectedIdx.value] as HTMLElement | undefined;
      item?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    });
  }

  return {
    history,
    previewRecord,
    previewDataUrl,
    isLoadingPreview,
    selectedIdx,
    historyListRef,
    loadHistory,
    deleteRecord,
    showPreview,
    selectAndPreview,
    scrollToSelected,
  };
}

export type ScreenshotHistoryApi = ReturnType<typeof useScreenshotHistory>;

/** 键盘导航依赖的历史 API 子集 */
export interface ScreenshotKeyboardDeps {
  history: Ref<ScreenshotRecord[]>
  selectedIdx: Ref<number>
  previewRecord: Ref<ScreenshotRecord | null>
  selectAndPreview: (idx: number) => void
  deleteRecord: (id: string, e: Event) => Promise<void>
  openInEditor: (record: ScreenshotRecord) => void
}
