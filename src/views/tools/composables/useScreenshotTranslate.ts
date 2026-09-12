// @author ixxxxoooo
// 截图编辑器 — 微信风格原图叠字翻译（一律译中文，尽量一次接口）

import type { Ref } from 'vue';
import type { TranslatePatch } from '../screenshotTranslateUtils';
import type { OcrBlock } from '@/types';
import { onUnmounted, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { translateTextsToChinese } from '../screenshotBatchTranslate';
import { inflateTranslateBox, sampleBlockColors } from '../screenshotTranslateUtils';

const MAX_BLOCKS = 36;

export interface UseScreenshotTranslateOptions {
  editFilePath: Ref<string>
  editImage: Ref<HTMLImageElement | null>
  onUpdated: () => void
}

export function useScreenshotTranslate(options: UseScreenshotTranslateOptions) {
  const { editFilePath, editImage, onUpdated } = options;
  const { t } = useI18n();
  let sequence = 0;
  let disposed = false;

  const isTranslateBusy = shallowRef(false);
  const translateActive = shallowRef(false);
  const translatePatches = shallowRef<TranslatePatch[]>([]);
  const translateError = shallowRef('');

  watch(
    editFilePath,
    () => {
      sequence++;
      isTranslateBusy.value = false;
      translateActive.value = false;
      translatePatches.value = [];
      translateError.value = '';
      onUpdated();
    },
    { flush: 'sync' },
  );

  function clearTranslate() {
    sequence++;
    isTranslateBusy.value = false;
    translateActive.value = false;
    translatePatches.value = [];
    translateError.value = '';
    onUpdated();
  }

  function usableBlocks(blocks: OcrBlock[]): OcrBlock[] {
    return blocks.filter(b => b.text?.trim() && b.width >= 8 && b.height >= 8).slice(0, MAX_BLOCKS);
  }

  async function runTranslate(): Promise<void> {
    if (isTranslateBusy.value || !editFilePath.value)
      return;
    // 再次点击关闭叠字
    if (translateActive.value && translatePatches.value.length) {
      clearTranslate();
      return;
    }

    const request = ++sequence;
    isTranslateBusy.value = true;
    translateError.value = '';
    translatePatches.value = [];
    translateActive.value = true;
    onUpdated();

    try {
      const result = await fasty.ocr.recognize(editFilePath.value, ['zh-Hans', 'en']);
      if (disposed || request !== sequence)
        return;
      const blocks = usableBlocks(result?.blocks ?? []);
      if (!blocks.length) {
        translateError.value = t('screenshotEditor.translateNoText');
        translateActive.value = false;
        logger.info('screenshot-editor', '翻译：未识别到文字');
        return;
      }

      const sources = blocks.map(b => b.text.trim());
      const image = editImage.value;
      // 一律译中文；优先一次接口，失败再按块
      const translatedList = await translateTextsToChinese(sources);
      if (disposed || request !== sequence)
        return;

      const patches = blocks.map((block, i) => {
        const box = inflateTranslateBox(block.x, block.y, block.width, block.height);
        const colors = image
          ? sampleBlockColors(image, block.x, block.y, block.width, block.height)
          : { bg: '#ffffff', fg: '#111111' };
        return {
          ...box,
          text: (translatedList[i] || sources[i] || '').trim(),
          bg: colors.bg,
          fg: colors.fg,
        } satisfies TranslatePatch;
      });

      translatePatches.value = patches;
      translateActive.value = true;
      onUpdated();
    }
    catch (e) {
      if (disposed || request !== sequence)
        return;
      translateActive.value = false;
      translatePatches.value = [];
      translateError.value = t('screenshotEditor.translateFailed');
      logger.error('screenshot-editor', '叠字翻译失败', e);
      onUpdated();
    }
    finally {
      if (!disposed && request === sequence)
        isTranslateBusy.value = false;
    }
  }

  onUnmounted(() => {
    disposed = true;
    sequence++;
  });

  return {
    isTranslateBusy,
    translateActive,
    translatePatches,
    translateError,
    runTranslate,
    clearTranslate,
  };
}
