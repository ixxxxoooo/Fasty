// @author ixxxxoooo
// 翻译助手 — 权威词典查询

import type { Ref } from 'vue';
import type { DictEntry } from '../types';
import { ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

interface DictionaryApiMeaning {
  partOfSpeech: string
  definitions: Array<{
    definition: string
    example?: string
  }>
}

interface DictionaryApiPhonetic {
  text?: string
  audio?: string
}

interface DictionaryApiEntry {
  word: string
  phonetic?: string
  phonetics?: DictionaryApiPhonetic[]
  meanings?: DictionaryApiMeaning[]
}

export interface UseTranslatorDictionaryReturn {
  dictEntry: Ref<DictEntry | null>
  isDictLoading: Ref<boolean>
  fetchDictionary: (word: string) => Promise<void>
  clearDictEntry: () => void
  playAudioUrl: (url?: string) => void
}

export function useTranslatorDictionary(): UseTranslatorDictionaryReturn {
  const dictEntry = ref<DictEntry | null>(null);
  const isDictLoading = ref(false);

  function clearDictEntry(): void {
    dictEntry.value = null;
  }

  async function fetchDictionary(word: string): Promise<void> {
    isDictLoading.value = true;
    try {
      const cleanWord = word.trim().toLowerCase();
      const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanWord)}`;
      const httpRes = (await fasty.httpRequest({ url, method: 'GET', timeout: 8000 })) as {
        status: number
        body: string
      };
      if (!httpRes || httpRes.status < 200 || httpRes.status >= 300) {
        dictEntry.value = null;
        return;
      }
      const data = JSON.parse(httpRes.body) as DictionaryApiEntry[];
      if (Array.isArray(data) && data[0]) {
        const item = data[0];
        let ukAudio = '';
        let usAudio = '';
        if (Array.isArray(item.phonetics)) {
          for (const p of item.phonetics) {
            if (p.audio?.includes('-uk'))
              ukAudio = p.audio;
            if (p.audio?.includes('-us'))
              usAudio = p.audio;
            if (!ukAudio && p.audio)
              ukAudio = p.audio;
          }
        }

        dictEntry.value = {
          word: item.word,
          phonetic: item.phonetic || item.phonetics?.[0]?.text,
          audioUk: ukAudio,
          audioUs: usAudio,
          meanings: (item.meanings || []).slice(0, 3).map(m => ({
            partOfSpeech: m.partOfSpeech,
            definitions: (m.definitions || []).slice(0, 2).map(d => ({
              definition: d.definition,
              example: d.example,
            })),
          })),
        };
      }
    }
    catch (e: unknown) {
      logger.debug('translator', '查询词典失败', e);
      dictEntry.value = null;
    }
    finally {
      isDictLoading.value = false;
    }
  }

  function playAudioUrl(url?: string): void {
    if (!url)
      return;
    try {
      const audio = new Audio(url);
      void audio.play();
    }
    catch (err) {
      logger.warn('translator', '音频播放失败', err);
    }
  }

  return {
    dictEntry,
    isDictLoading,
    fetchDictionary,
    clearDictEntry,
    playAudioUrl,
  };
}
