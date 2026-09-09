// @author ixxxxoooo
// 翻译助手 — 翻译核心逻辑

import type { ComputedRef, Ref } from 'vue';
import type { AiStyle, EngineMode } from '../types';
import { invoke } from '@tauri-apps/api/core';
import { onUnmounted, ref, watch } from 'vue';
import { logger } from '@/utils/logger';

const TRANSLATE_DEBOUNCE_MS = 400;

export interface UseTranslatorTranslateOptions {
  input: Ref<string>
  result: Ref<string>
  engine: Ref<EngineMode>
  aiStyle: Ref<AiStyle>
  sourceLang: Ref<string>
  targetLang: Ref<string>
  effectiveSource: ComputedRef<string>
  effectiveTarget: ComputedRef<string>
  isSingleEnglishWord: ComputedRef<boolean>
  aiAvailable: Ref<boolean>
  showAiConfigDialog: Ref<boolean>
  compareFreeResult: Ref<string>
  compareAiResult: Ref<string>
  fetchDictionary: (word: string) => Promise<void>
  clearDictEntry: () => void
  saveToHistory: (src: string, res: string, eng: string) => void
  pluginData: Record<string, string>
  t: (key: string, ...args: unknown[]) => string
}

export interface UseTranslatorTranslateReturn {
  isTranslating: Ref<boolean>
  triggerTranslationFlow: () => Promise<void>
}

export function useTranslatorTranslate(options: UseTranslatorTranslateOptions): UseTranslatorTranslateReturn {
  const {
    input,
    result,
    engine,
    aiStyle,
    sourceLang,
    targetLang,
    effectiveSource,
    effectiveTarget,
    isSingleEnglishWord,
    aiAvailable,
    showAiConfigDialog,
    compareFreeResult,
    compareAiResult,
    fetchDictionary,
    clearDictEntry,
    saveToHistory,
    pluginData,
    t,
  } = options;

  const isTranslating = ref(false);
  let translateTimer: ReturnType<typeof setTimeout> | null = null;
  let currentRequestId = 0;

  async function requestAiTranslation(text: string, style: AiStyle): Promise<string> {
    const langNames: Record<string, string> = {
      'auto': '',
      'zh-CN': 'Simplified Chinese (简体中文)',
      'en': 'English (US)',
      'ja': 'Japanese (日本語)',
      'ko': 'Korean (한국어)',
      'fr': 'French (Français)',
      'de': 'German (Deutsch)',
      'es': 'Spanish (Español)',
      'ru': 'Russian (Русский)',
    };
    const targetName = langNames[effectiveTarget.value] || effectiveTarget.value;

    let promptInstruction = `Translate the following text into ${targetName}.`;
    if (style === 'polish') {
      promptInstruction = `Translate and polish the following text into ${targetName}, making it elegant, natural, and fluent for native speakers.`;
    }
    else if (style === 'academic') {
      promptInstruction = `Translate the following text into ${targetName} using formal, precise academic and scientific prose.`;
    }
    else if (style === 'casual') {
      promptInstruction = `Translate the following text into ${targetName} using natural, colloquial, everyday conversational style.`;
    }

    const reply = await invoke<{ role: string, content: string | null }>('ai_chat', {
      messages: [
        {
          role: 'system',
          content: `You are a world-class translation engine. ${promptInstruction} Output ONLY the translation directly, without greetings, explanations, notes, pinyin, or markdown quotes.`,
        },
        { role: 'user', content: text },
      ],
    });

    if (reply?.content) {
      return reply.content.trim();
    }
    throw new Error('AI 返回内容为空');
  }

  async function doFreeTranslate(text: string, reqId?: number): Promise<void> {
    isTranslating.value = true;
    try {
      const translated = await invoke<string>('translate_text', {
        text,
        from: effectiveSource.value,
        to: effectiveTarget.value,
      });
      if (reqId && reqId !== currentRequestId)
        return;
      result.value = translated;
      saveToHistory(text, translated, 'MyMemory');
    }
    catch (e) {
      if (reqId && reqId !== currentRequestId)
        return;
      logger.error('translator', 'MyMemory 翻译失败', e);
      result.value = t('translator.translateFailed', { error: String(e) });
    }
    finally {
      if (!reqId || reqId === currentRequestId) {
        isTranslating.value = false;
      }
    }
  }

  async function doAiOnlyTranslate(text: string, reqId?: number): Promise<void> {
    if (!aiAvailable.value) {
      showAiConfigDialog.value = true;
      await doFreeTranslate(text, reqId);
      return;
    }

    isTranslating.value = true;
    try {
      const translated = await requestAiTranslation(text, aiStyle.value);
      if (reqId && reqId !== currentRequestId)
        return;
      result.value = translated;
      saveToHistory(text, translated, `AI (${aiStyle.value})`);
    }
    catch (e) {
      if (reqId && reqId !== currentRequestId)
        return;
      logger.error('translator', 'AI 翻译失败', e);
      result.value = t('translator.translateFailed', { error: String(e) });
    }
    finally {
      if (!reqId || reqId === currentRequestId) {
        isTranslating.value = false;
      }
    }
  }

  async function doCompareTranslate(text: string, reqId?: number): Promise<void> {
    isTranslating.value = true;
    try {
      const freePromise = invoke<string>('translate_text', {
        text,
        from: effectiveSource.value,
        to: effectiveTarget.value,
      });

      const aiPromise = aiAvailable.value
        ? requestAiTranslation(text, aiStyle.value)
        : Promise.resolve(t('translator.aiNotConfiguredCompare'));

      const [freeRes, aiRes] = await Promise.allSettled([freePromise, aiPromise]);
      if (reqId && reqId !== currentRequestId)
        return;

      compareFreeResult.value = freeRes.status === 'fulfilled' ? freeRes.value : t('translator.fetchFailed');
      compareAiResult.value = aiRes.status === 'fulfilled' ? aiRes.value : t('translator.fetchFailed');
      result.value = compareFreeResult.value;

      saveToHistory(text, `${compareFreeResult.value} | ${compareAiResult.value}`, t('translator.compareEngine'));
    }
    finally {
      if (!reqId || reqId === currentRequestId) {
        isTranslating.value = false;
      }
    }
  }

  async function triggerTranslationFlow(): Promise<void> {
    const text = input.value.trim();
    if (!text)
      return;

    const reqId = ++currentRequestId;

    if (isSingleEnglishWord.value) {
      void fetchDictionary(text);
    }
    else {
      clearDictEntry();
    }

    if (engine.value === 'compare') {
      await doCompareTranslate(text, reqId);
    }
    else if (engine.value === 'ai') {
      await doAiOnlyTranslate(text, reqId);
    }
    else {
      await doFreeTranslate(text, reqId);
    }
  }

  watch(input, (v) => {
    pluginData.content = v;
    if (translateTimer)
      clearTimeout(translateTimer);
    if (!v.trim()) {
      result.value = '';
      compareFreeResult.value = '';
      compareAiResult.value = '';
      clearDictEntry();
      return;
    }
    translateTimer = setTimeout(() => void triggerTranslationFlow(), TRANSLATE_DEBOUNCE_MS);
  });

  watch([engine, aiStyle, sourceLang, targetLang], () => {
    if (input.value.trim()) {
      if (translateTimer)
        clearTimeout(translateTimer);
      void triggerTranslationFlow();
    }
  });

  onUnmounted(() => {
    if (translateTimer)
      clearTimeout(translateTimer);
  });

  return {
    isTranslating,
    triggerTranslationFlow,
  };
}
