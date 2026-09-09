// @author ixxxxoooo
// 简明英汉词典 — 原生语音合成发音

import type { Ref } from 'vue';
import { ref } from 'vue';
import { logger } from '@/utils/logger';

export type TtsLang = 'en-US' | 'en-GB';

export interface UseDictionaryTtsReturn {
  isSpeaking: Ref<boolean>
  playPronunciation: (text?: string, lang?: TtsLang) => void
}

/** 原生系统语音朗读（支持英美独立口音，纯离线、零延迟） */
export function useDictionaryTts(): UseDictionaryTtsReturn {
  const isSpeaking = ref(false);

  function playPronunciation(text?: string, lang: TtsLang = 'en-US'): void {
    const toSpeak = text?.trim();
    if (!toSpeak || typeof window === 'undefined' || !window.speechSynthesis)
      return;

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(toSpeak);
      utterance.lang = lang;
      utterance.rate = 0.9;
      isSpeaking.value = true;
      utterance.onend = () => {
        isSpeaking.value = false;
      };
      utterance.onerror = () => {
        isSpeaking.value = false;
      };
      window.speechSynthesis.speak(utterance);
    }
    catch (e: unknown) {
      isSpeaking.value = false;
      logger.warn('dictionary', '发音失败', e);
    }
  }

  return {
    isSpeaking,
    playPronunciation,
  };
}
