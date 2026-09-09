// @author ixxxxoooo
// 翻译助手 — TTS 语音合成

import type { Ref } from 'vue';
import type { SpeakingField } from '../types';
import { onUnmounted, ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { hasChinese } from '../langUtils';

export interface UseTranslatorTtsReturn {
  isSpeaking: Ref<boolean>
  speakingField: Ref<SpeakingField | null>
  speakText: (text: string, field: SpeakingField) => Promise<void>
}

export function useTranslatorTts(): UseTranslatorTtsReturn {
  const isSpeaking = ref(false);
  const speakingField = ref<SpeakingField | null>(null);
  let fallbackResetTimer: ReturnType<typeof setTimeout> | null = null;

  async function speakText(text: string, field: SpeakingField): Promise<void> {
    if (!text.trim())
      return;
    if (isSpeaking.value && speakingField.value === field) {
      try {
        await fasty.tts.stop();
      }
      catch (e) {
        logger.warn('translator', '停止 TTS 朗读失败', e);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      isSpeaking.value = false;
      speakingField.value = null;
      return;
    }

    isSpeaking.value = true;
    speakingField.value = field;
    const isEn = !hasChinese(text);

    try {
      await fasty.tts.speak(text, 180, isEn ? 'Samantha' : 'Tingting');
    }
    catch (e) {
      logger.warn('translator', '原生 TTS 朗读异常，启用浏览器 SpeechSynthesis 备用方案', e);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = isEn ? 'en-US' : 'zh-CN';
        utterance.rate = 1.0;
        utterance.onend = () => {
          isSpeaking.value = false;
          speakingField.value = null;
        };
        utterance.onerror = () => {
          isSpeaking.value = false;
          speakingField.value = null;
        };
        window.speechSynthesis.speak(utterance);
        return;
      }
    }
    finally {
      if (fallbackResetTimer)
        clearTimeout(fallbackResetTimer);
      fallbackResetTimer = setTimeout(
        () => {
          if (speakingField.value === field) {
            isSpeaking.value = false;
            speakingField.value = null;
          }
          fallbackResetTimer = null;
        },
        Math.min(Math.max(text.length * 90, 1500), 12000),
      );
    }
  }

  onUnmounted(async () => {
    if (fallbackResetTimer) {
      clearTimeout(fallbackResetTimer);
      fallbackResetTimer = null;
    }
    if (isSpeaking.value) {
      await fasty.tts.stop().catch(() => {});
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    }
  });

  return {
    isSpeaking,
    speakingField,
    speakText,
  };
}
