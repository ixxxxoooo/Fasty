// @author ixxxxoooo
// 截图编辑器 — OCR 识别与结果面板

import type { Ref } from 'vue';
import type { OcrBlock } from '@/types';
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { translateTextToChinese } from '../screenshotBatchTranslate';
import { isMostlyChinese } from '../screenshotTranslateUtils';

export interface UseScreenshotOcrOptions {
  editFilePath: Ref<string>
  showCopied: (field: string) => void
}

/**
 * OCR composable
 * 负责文字识别、结果面板、文字块高亮选中与复制、面板内快速翻译
 */
export function useScreenshotOcr(options: UseScreenshotOcrOptions) {
  const { editFilePath, showCopied } = options;
  const { t } = useI18n();
  let sequence = 0;
  let translateSeq = 0;
  let disposed = false;

  const isOcrBusy = ref(false);
  const ocrPanelOpen = ref(false);
  const ocrText = ref('');
  const ocrBlocks = shallowRef<OcrBlock[]>([]);
  const ocrSelected = ref<number[]>([]);
  const isOcrTranslateBusy = ref(false);
  const ocrTranslatedText = ref('');
  const ocrShowTranslated = ref(false);
  const ocrTranslateError = ref('');

  /** 面板当前展示的文本（原文或译文） */
  const ocrDisplayText = computed(() =>
    ocrShowTranslated.value && ocrTranslatedText.value ? ocrTranslatedText.value : ocrText.value,
  );

  watch(
    editFilePath,
    () => {
      sequence++;
      translateSeq++;
      isOcrBusy.value = false;
      ocrPanelOpen.value = false;
      ocrText.value = '';
      ocrBlocks.value = [];
      isOcrTranslateBusy.value = false;
      ocrTranslatedText.value = '';
      ocrShowTranslated.value = false;
      ocrTranslateError.value = '';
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
    ocrTranslatedText.value = '';
    ocrShowTranslated.value = false;
    ocrTranslateError.value = '';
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

  /** OCR 面板快速译中文；再点切回原文 */
  async function translateOcrPanel(): Promise<void> {
    const source = ocrText.value.trim();
    if (!source || isOcrBusy.value || isOcrTranslateBusy.value)
      return;

    // 已有译文时切换原文/译文
    if (ocrTranslatedText.value) {
      ocrShowTranslated.value = !ocrShowTranslated.value;
      ocrTranslateError.value = '';
      return;
    }

    if (isMostlyChinese(source)) {
      ocrTranslatedText.value = source;
      ocrShowTranslated.value = true;
      return;
    }

    const request = ++translateSeq;
    isOcrTranslateBusy.value = true;
    ocrTranslateError.value = '';
    try {
      const translated = await translateTextToChinese(source);
      if (disposed || request !== translateSeq)
        return;
      ocrTranslatedText.value = (translated || source).trim();
      ocrShowTranslated.value = true;
    }
    catch (e: unknown) {
      if (disposed || request !== translateSeq)
        return;
      ocrTranslateError.value = t('screenshotEditor.translateFailed');
      logger.error('screenshot-editor', 'OCR 面板翻译失败', e);
    }
    finally {
      if (!disposed && request === translateSeq)
        isOcrTranslateBusy.value = false;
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
    translateSeq++;
    onOcrResizeEnd();
  });

  return {
    isOcrBusy,
    ocrPanelOpen,
    ocrText,
    ocrDisplayText,
    ocrBlocks,
    ocrSelected,
    ocrPanelWidth,
    isOcrTranslateBusy,
    ocrShowTranslated,
    ocrTranslateError,
    onOcrResizeStart,
    runOcr,
    copyOcrText,
    translateOcrPanel,
    toggleOcrSelect,
  };
}
