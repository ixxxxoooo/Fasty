// @author ixxxxoooo
// 翻译助手 — 剪贴板读写

import type { Ref } from 'vue';
import { onUnmounted, ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const COPY_FEEDBACK_MS = 1500;

export interface UseTranslatorClipboardOptions {
  input: Ref<string>
}

export interface UseTranslatorClipboardReturn {
  copiedField: Ref<string>
  pasteFromClipboard: () => Promise<void>
  copyText: (text: string, field: string) => void
}

export function useTranslatorClipboard(options: UseTranslatorClipboardOptions): UseTranslatorClipboardReturn {
  const { input } = options;

  const copiedField = ref('');
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  async function pasteFromClipboard(): Promise<void> {
    try {
      const text = await navigator.clipboard.readText();
      if (text)
        input.value = text;
    }
    catch (e) {
      logger.warn('translator', '读取剪贴板失败', e);
    }
  }

  function copyText(text: string, field: string): void {
    fasty.clipboard.write(text);
    copiedField.value = field;
    if (copyTimer)
      clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copiedField.value = ''), COPY_FEEDBACK_MS);
  }

  onUnmounted(() => {
    if (copyTimer)
      clearTimeout(copyTimer);
  });

  return {
    copiedField,
    pasteFromClipboard,
    copyText,
  };
}
