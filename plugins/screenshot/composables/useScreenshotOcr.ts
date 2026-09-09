// @author ixxxxoooo
// 截图预览 OCR 文字识别

import type { ScreenshotRecord } from '../types';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

export function useScreenshotOcr() {
  const { t } = useI18n();
  const ocrResult = ref('');
  const isOcrLoading = ref(false);
  const showOcrPanel = ref(false);

  /** 对当前预览截图执行 OCR 文字识别 */
  async function ocrFromPreview(record: ScreenshotRecord): Promise<void> {
    isOcrLoading.value = true;
    showOcrPanel.value = true;
    ocrResult.value = '';
    try {
      const result = await fasty.ocr.recognize(record.path, ['zh-Hans', 'en']);
      ocrResult.value = result?.text || t('screenshot.ocrNoText') || '未识别到文字';
    }
    catch (e) {
      ocrResult.value = String(e);
      logger.error('screenshot', 'OCR 识别失败', e);
    }
    finally {
      isOcrLoading.value = false;
    }
  }

  /** 复制 OCR 结果到剪贴板 */
  async function copyOcrResult(): Promise<void> {
    if (!ocrResult.value)
      return;
    try {
      await fasty.clipboard.write(ocrResult.value);
    }
    catch (e) {
      logger.error('screenshot', '复制 OCR 结果失败', e);
    }
  }

  return {
    ocrResult,
    isOcrLoading,
    showOcrPanel,
    ocrFromPreview,
    copyOcrResult,
  };
}
