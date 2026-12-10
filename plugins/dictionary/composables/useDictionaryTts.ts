// @author ixxxxoooo
// 简明英汉词典 — 原生语音合成发音

import type { Ref } from 'vue';
import { onUnmounted, ref } from 'vue';
import { logger } from '@/utils/logger';
import { youdaoAudioUrl } from '../youdaoApi';

export type TtsLang = 'en-US' | 'en-GB';

export interface UseDictionaryTtsReturn {
  isSpeaking: Ref<boolean>
  playPronunciation: (text?: string, lang?: TtsLang) => void
}

/** 原生系统语音朗读（支持英美独立口音，纯离线、零延迟） */
export function useDictionaryTts(options: { preferRealVoice?: Ref<boolean> } = {}): UseDictionaryTtsReturn {
  const isSpeaking = ref(false);
  let audio: HTMLAudioElement | null = null;

  /** 播放有道真人发音；失败时返回 false，由调用方降级到系统朗读 */
  async function playRealVoice(word: string, lang: TtsLang): Promise<boolean> {
    try {
      audio?.pause();
      audio = new Audio(youdaoAudioUrl(word, lang === 'en-GB' ? 1 : 2));
      audio.onended = () => {
        isSpeaking.value = false;
      };
      isSpeaking.value = true;
      await audio.play();
      return true;
    }
    catch (e: unknown) {
      isSpeaking.value = false;
      logger.debug('dictionary', '真人发音不可用，降级系统朗读', e);
      return false;
    }
  }

  function playPronunciation(text?: string, lang: TtsLang = 'en-US'): void {
    const toSpeak = text?.trim();
    if (!toSpeak)
      return;
    if (options.preferRealVoice?.value && /^[a-z][a-z' -]*$/i.test(toSpeak)) {
      void playRealVoice(toSpeak, lang).then((ok) => {
        if (!ok)
          speak(toSpeak, lang);
      });
      return;
    }
    speak(toSpeak, lang);
  }

  /** 系统语音朗读（离线兜底） */
  function speak(toSpeak: string, lang: TtsLang): void {
    if (typeof window === 'undefined' || !window.speechSynthesis)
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

  onUnmounted(() => {
    audio?.pause();
  });

  return {
    isSpeaking,
    playPronunciation,
  };
}
