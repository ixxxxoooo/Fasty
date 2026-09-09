// @author ixxxxoooo
// 简明英汉词典 — 释义与例句剪贴板复制

import type { Ref } from 'vue';
import { onUnmounted, ref } from 'vue';
import { logger } from '@/utils/logger';
import { COPY_FEEDBACK_DURATION_MS } from '../constants';

export type CopiedField = 'word' | 'definition' | null;

export interface UseDictionaryClipboardReturn {
  copiedField: Ref<CopiedField>
  handleCopy: (type: 'word' | 'definition', text: string) => Promise<void>
}

export function useDictionaryClipboard(): UseDictionaryClipboardReturn {
  const copiedField = ref<CopiedField>(null);
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  /** 快捷复制 */
  async function handleCopy(type: 'word' | 'definition', text: string): Promise<void> {
    if (!text)
      return;
    try {
      await navigator.clipboard.writeText(text);
      copiedField.value = type;
      if (copyTimer)
        clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copiedField.value = null;
      }, COPY_FEEDBACK_DURATION_MS);
    }
    catch (e: unknown) {
      logger.warn('dictionary', '复制剪贴板失败', e);
    }
  }

  onUnmounted(() => {
    if (copyTimer)
      clearTimeout(copyTimer);
  });

  return {
    copiedField,
    handleCopy,
  };
}
