// @author ixxxxoooo
// 截图编辑器 — OCR 识别与结果面板

import type { Ref } from 'vue';
import type { OcrBlock } from '@/types';
import { onUnmounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

export interface UseScreenshotOcrOptions {
  editFilePath: Ref<string>
  showCopied: (field: string) => void
}

/**
 * OCR composable
 * 负责文字识别、结果面板、文字块高亮选中与复制
 */
export function useScreenshotOcr(options: UseScreenshotOcrOptions) {
  const { editFilePath, showCopied } = options;
  const { t } = useI18n();
  let sequence = 0;
  let disposed = false;

  const isOcrBusy = ref(false);
  const ocrPanelOpen = ref(false);
  const ocrText = ref('');
  const ocrBlocks = shallowRef<OcrBlock[]>([]);
  const ocrSelected = ref<number[]>([]);

  watch(
    editFilePath,
    () => {
      sequence++;
      isOcrBusy.value = false;
      ocrPanelOpen.value = false;
      ocrText.value = '';
      ocrBlocks.value = [];
    },
    { flush: 'sync' },
  );
  const ocrPanelWidth = ref(280);
  const OCR_PANEL_MIN_W = 200;
  const OCR_PANEL_MAX_W = 520;
  let ocrResizing = false;
  let ocrResizeStartX = 0;
  let ocrResizeStartW = 0;

  function onOcrResizeMove(e: MouseEvent) {
    if (!ocrResizing)
      return;
    ocrPanelWidth.value = Math.min(
      OCR_PANEL_MAX_W,
      Math.max(OCR_PANEL_MIN_W, ocrResizeStartW + (ocrResizeStartX - e.clientX)),
    );
  }

  function onOcrResizeEnd() {
    ocrResizing = false;
    document.removeEventListener('mousemove', onOcrResizeMove);
    document.removeEventListener('mouseup', onOcrResizeEnd);
  }

  function onOcrResizeStart(e: MouseEvent) {
    ocrResizing = true;
    ocrResizeStartX = e.clientX;
    ocrResizeStartW = ocrPanelWidth.value;
    document.addEventListener('mousemove', onOcrResizeMove);
    document.addEventListener('mouseup', onOcrResizeEnd);
    e.preventDefault();
  }

  async function runOcr() {
    if (isOcrBusy.value || !editFilePath.value)
      return;
    const request = ++sequence;
    isOcrBusy.value = true;
    ocrPanelOpen.value = true;
    ocrText.value = '';
    ocrBlocks.value = [];
    ocrSelected.value = [];
    try {
      const result = await fasty.ocr.recognize(editFilePath.value, ['zh-Hans', 'en']);
      if (disposed || request !== sequence)
        return;
      ocrText.value = result?.text || '';
      ocrBlocks.value = result?.blocks ?? [];
      if (!ocrText.value)
        logger.info('screenshot-editor', 'OCR 未识别到文字');
    }
    catch (e) {
      if (disposed || request !== sequence)
        return;
      ocrText.value = t('ocr.operationFailed');
      logger.error('screenshot-editor', 'OCR 识别失败', e);
    }
    finally {
      if (!disposed && request === sequence)
        isOcrBusy.value = false;
    }
  }

  async function copyOcrText(text: string) {
    if (!text)
      return;
    try {
      await fasty.clipboard.write(text);
      showCopied('ocr');
    }
    catch (e) {
      logger.error('screenshot-editor', '复制 OCR 文本失败', e);
    }
  }

  function copySelectedOcr() {
    const text = ocrSelected.value
      .map(idx => ocrBlocks.value[idx]?.text)
      .filter(Boolean)
      .join('\n');
    if (text)
      void copyOcrText(text);
  }

  function toggleOcrSelect(i: number, event?: MouseEvent) {
    const multi = event?.shiftKey || event?.metaKey || event?.ctrlKey || false;
    if (multi) {
      ocrSelected.value = ocrSelected.value.includes(i)
        ? ocrSelected.value.filter(x => x !== i)
        : [...ocrSelected.value, i];
    }
    else {
      ocrSelected.value = [i];
    }
    copySelectedOcr();
  }

  onUnmounted(() => {
    disposed = true;
    sequence++;
    onOcrResizeEnd();
  });

  return {
    isOcrBusy,
    ocrPanelOpen,
    ocrText,
    ocrBlocks,
    ocrSelected,
    ocrPanelWidth,
    onOcrResizeStart,
    runOcr,
    copyOcrText,
    toggleOcrSelect,
  };
}
