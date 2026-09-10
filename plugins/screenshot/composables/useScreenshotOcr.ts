// @author ixxxxoooo
// 截图预览 OCR 文字识别 — 右侧面板 + 拖拽调宽

import type { ScreenshotRecord } from '../types';
import { onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { clampOcrPanelWidth, OCR_PANEL_DEFAULT_W } from '../screenshotOcrUtils';

export function useScreenshotOcr() {
  const { t } = useI18n();
  const ocrResult = ref('');
  const isOcrLoading = ref(false);
  const showOcrPanel = ref(false);
  const ocrCopied = ref(false);
  const ocrPanelWidth = ref(OCR_PANEL_DEFAULT_W);

  let sequence = 0;
  let disposed = false;
  watch(showOcrPanel, (open) => {
    if (!open) {
      sequence++;
      isOcrLoading.value = false;
    }
  });
  let ocrResizing = false;
  let ocrResizeStartX = 0;
  let ocrResizeStartW = 0;
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  /** 对当前预览截图执行 OCR 文字识别 */
  async function ocrFromPreview(record: ScreenshotRecord): Promise<void> {
    const request = ++sequence;
    isOcrLoading.value = true;
    showOcrPanel.value = true;
    ocrResult.value = '';
    try {
      const result = await fasty.ocr.recognize(record.path, ['zh-Hans', 'en']);
      if (disposed || request !== sequence)
        return;
      ocrResult.value = result?.text || t('screenshot.ocrNoText');
    }
    catch (e: unknown) {
      if (disposed || request !== sequence)
        return;
      ocrResult.value = t('ocr.operationFailed');
      logger.error('screenshot', 'OCR 识别失败', e);
    }
    finally {
      if (!disposed && request === sequence)
        isOcrLoading.value = false;
    }
  }

  /** 复制 OCR 结果到剪贴板 */
  async function copyOcrResult(): Promise<void> {
    if (!ocrResult.value)
      return;
    try {
      await fasty.clipboard.write(ocrResult.value);
      ocrCopied.value = true;
      if (copyTimer)
        clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        ocrCopied.value = false;
        copyTimer = null;
      }, 1500);
    }
    catch (e: unknown) {
      logger.error('screenshot', '复制 OCR 结果失败', e);
    }
  }

  function onOcrResizeMove(e: MouseEvent) {
    if (!ocrResizing)
      return;
    // 从右侧弹出：鼠标左移加宽，右移收窄
    ocrPanelWidth.value = clampOcrPanelWidth(ocrResizeStartW + (ocrResizeStartX - e.clientX));
  }

  function onOcrResizeEnd() {
    if (!ocrResizing)
      return;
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

  onUnmounted(() => {
    disposed = true;
    sequence++;
    onOcrResizeEnd();
    if (copyTimer) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
  });

  return {
    ocrResult,
    isOcrLoading,
    showOcrPanel,
    ocrCopied,
    ocrPanelWidth,
    ocrFromPreview,
    copyOcrResult,
    onOcrResizeStart,
  };
}
