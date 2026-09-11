// @author ixxxxoooo
// OCR 识别：截图/粘贴/选图与结果处理

import type { OcrResult } from '@/types';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { computed, onUnmounted, ref, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

export interface UseOcrRecognitionOptions {
  /** 识别开始前回调（如重置文字块选中） */
  onBeforeRecognize?: () => void
  /** 识别结束后回调（如刷新叠加层布局） */
  onAfterRecognize?: () => void | Promise<void>
}

export function useOcrRecognition(options: UseOcrRecognitionOptions = {}) {
  const { onBeforeRecognize, onAfterRecognize } = options;
  const { t } = useI18n();

  /** 当前识别的图片路径 */
  const imagePath = ref('');
  /** 图片预览 src（asset 协议） */
  const imagePreviewSrc = ref('');
  /** 图片原始尺寸 */
  const imageWidth = ref(0);
  const imageHeight = ref(0);
  /** OCR 结果 */
  const ocrResult = shallowRef<OcrResult | null>(null);
  /** 是否正在识别 */
  const isRecognizing = ref(false);
  /** 是否正在截图 */
  const isCapturing = ref(false);
  /** 已复制提示 */
  const copiedHint = ref(false);
  /** 错误信息 */
  const errorMsg = ref('');
  /** 识别耗时（毫秒） */
  const recognizeTime = ref(0);

  let requestSeq = 0;
  let inputSeq = 0;
  let disposed = false;
  onUnmounted(() => {
    disposed = true;
    requestSeq++;
    clearCopyTimer();
  });

  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  /** 识别出的全部文本 */
  const fullText = computed(() => ocrResult.value?.text || '');
  /** 文字块列表 */
  const blocks = computed(() => ocrResult.value?.blocks || []);
  /** 是否有图片可操作 */
  const hasImage = computed(() => !!imagePath.value);
  /** 是否有识别结果 */
  const hasResult = computed(() => !!ocrResult.value && fullText.value.length > 0);

  async function captureAndRecognize(): Promise<void> {
    const input = ++inputSeq;
    isCapturing.value = true;
    errorMsg.value = '';
    try {
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const win = getCurrentWebviewWindow();
      await win.hide();
      const deadline = Date.now() + 500;
      while (Date.now() < deadline) {
        const visible = await win.isVisible().catch(() => false);
        if (!visible)
          break;
        await new Promise(r => setTimeout(r, 16));
      }
      // 区域截图：复用原生 Snipaste 覆盖层的轻量框选模式，框选后返回裁剪图路径
      const res = await invoke<{ path: string, width: number, height: number } | null>('capture_area_native', {
        mode: 'area',
        purpose: 'path',
      });
      if (disposed || input !== inputSeq)
        return;
      await win.show();
      await win.setFocus();
      if (!res)
        return;
      await setImageAndRecognize(res.path, res.width, res.height);
    }
    catch (e: unknown) {
      if (disposed || input !== inputSeq)
        return;
      if (!String(e).includes('取消')) {
        errorMsg.value = t('ocr.operationFailed');
        logger.error('ocr', '截图识别失败', e);
      }
      try {
        const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
        await getCurrentWebviewWindow().show();
      }
      catch (restoreErr) {
        logger.warn('ocr', '恢复窗口显示失败', restoreErr);
      }
    }
    finally {
      isCapturing.value = false;
    }
  }

  async function pasteAndRecognize(): Promise<void> {
    const input = ++inputSeq;
    errorMsg.value = '';
    try {
      const base64 = await fasty.clipboard.readImage();
      if (disposed || input !== inputSeq)
        return;
      if (!base64) {
        errorMsg.value = t('ocr.noClipboardImage');
        return;
      }
      imagePath.value = `base64:${base64}`;
      imagePreviewSrc.value = `data:image/png;base64,${base64}`;
      const img = new Image();
      img.onload = () => {
        if (disposed || input !== inputSeq)
          return;
        imageWidth.value = img.naturalWidth;
        imageHeight.value = img.naturalHeight;
      };
      img.src = imagePreviewSrc.value;
      await doRecognize();
    }
    catch (e: unknown) {
      errorMsg.value = t('ocr.operationFailed');
      logger.error('ocr', '剪贴板识别失败', e);
    }
  }

  async function pickFileAndRecognize(): Promise<void> {
    const input = ++inputSeq;
    errorMsg.value = '';
    try {
      const result = await fasty.showOpenDialog({
        title: t('ocr.selectImage'),
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'webp', 'tiff', 'gif'] }],
        multiple: false,
      });
      if (disposed || input !== inputSeq || !result || result.length === 0)
        return;
      const filePath = result[0];
      const [w, h] = await invoke<[number, number]>('get_image_dimensions', { path: filePath });
      if (!disposed && input === inputSeq)
        await setImageAndRecognize(filePath, w, h);
    }
    catch (e: unknown) {
      errorMsg.value = t('ocr.operationFailed');
      logger.error('ocr', '选择文件识别失败', e);
    }
  }

  async function setImageAndRecognize(path: string, width: number, height: number): Promise<void> {
    if (disposed)
      return;
    imagePath.value = path;
    imagePreviewSrc.value = convertFileSrc(path);
    imageWidth.value = width;
    imageHeight.value = height;
    await doRecognize();
  }

  async function doRecognize(): Promise<void> {
    const seq = ++requestSeq;
    if (disposed || !imagePath.value)
      return;
    onBeforeRecognize?.();
    isRecognizing.value = true;
    ocrResult.value = null;
    errorMsg.value = '';
    recognizeTime.value = 0;

    const startTime = performance.now();
    try {
      const result = await fasty.ocr.recognize(imagePath.value, ['zh-Hans', 'en']);
      if (disposed || seq !== requestSeq)
        return;
      recognizeTime.value = Math.round(performance.now() - startTime);
      ocrResult.value = result;
      if (!result?.text) {
        errorMsg.value = t('ocr.noTextFound');
      }
      logger.info('ocr', `识别完成，${result?.blocks?.length || 0} 个文字块，耗时 ${recognizeTime.value}ms`);
    }
    catch (e: unknown) {
      if (disposed || seq !== requestSeq)
        return;
      recognizeTime.value = Math.round(performance.now() - startTime);
      errorMsg.value = t('ocr.operationFailed');
      logger.error('ocr', 'OCR 识别失败', e);
    }
    finally {
      if (!disposed && seq === requestSeq) {
        isRecognizing.value = false;
        await onAfterRecognize?.();
      }
    }
  }

  async function copyText(text?: string, selectedText?: string): Promise<void> {
    const content = text || selectedText || fullText.value;
    if (!content)
      return;
    try {
      await fasty.clipboard.write(content);
      copiedHint.value = true;
      if (copyTimer)
        clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copiedHint.value = false), 1500);
    }
    catch (e) {
      logger.error('ocr', '复制失败', e);
    }
  }

  async function captureRecognizeAndCopy(): Promise<void> {
    await captureAndRecognize();
    if (hasResult.value) {
      await copyText(fullText.value);
    }
  }

  async function translateResult(selectedText: string): Promise<void> {
    if (!fullText.value)
      return;
    try {
      const { emitTo } = await import('@tauri-apps/api/event');
      await emitTo('launcher', 'super-panel-navigate', {
        pluginId: 'translator',
        query: { text: selectedText, from: 'ocr' },
      });
    }
    catch (e) {
      logger.error('ocr', '跳转翻译失败', e);
    }
  }

  function clearResult(): void {
    inputSeq++;
    requestSeq++;
    isRecognizing.value = false;
    recognizeTime.value = 0;
    imagePath.value = '';
    imagePreviewSrc.value = '';
    ocrResult.value = null;
    errorMsg.value = '';
    imageWidth.value = 0;
    imageHeight.value = 0;
  }

  function clearCopyTimer(): void {
    if (copyTimer)
      clearTimeout(copyTimer);
  }

  return {
    imagePath,
    imagePreviewSrc,
    imageWidth,
    imageHeight,
    ocrResult,
    isRecognizing,
    isCapturing,
    copiedHint,
    errorMsg,
    recognizeTime,
    fullText,
    blocks,
    hasImage,
    hasResult,
    captureAndRecognize,
    pasteAndRecognize,
    pickFileAndRecognize,
    setImageAndRecognize,
    doRecognize,
    copyText,
    captureRecognizeAndCopy,
    translateResult,
    clearResult,
    clearCopyTimer,
  };
}

export type OcrRecognitionApi = ReturnType<typeof useOcrRecognition>;
