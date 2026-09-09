// @author ixxxxoooo
// 翻译助手 — 语言管理与切换

import type { ComputedRef, Ref } from 'vue';
import type { LanguageOption } from '../types';
import { computed, ref } from 'vue';
import { resolveEffectiveLanguages, swapLanguages } from '../langUtils';

export interface UseTranslatorLanguagesOptions {
  input: Ref<string>
  result: Ref<string>
  t: (key: string, ...args: unknown[]) => string
}

export interface UseTranslatorLanguagesReturn {
  sourceLang: Ref<string>
  targetLang: Ref<string>
  languages: ComputedRef<LanguageOption[]>
  quickLangs: ComputedRef<Array<{ code: string, label: string }>>
  sourceLangOptions: ComputedRef<Array<{ value: string, label: string }>>
  targetLangOptions: ComputedRef<Array<{ value: string, label: string }>>
  effectiveSource: ComputedRef<string>
  effectiveTarget: ComputedRef<string>
  isSingleEnglishWord: ComputedRef<boolean>
  swapLangs: () => void
}

export function useTranslatorLanguages(options: UseTranslatorLanguagesOptions): UseTranslatorLanguagesReturn {
  const { input, result, t } = options;

  const sourceLang = ref('auto');
  const targetLang = ref('en');

  const languages = computed<LanguageOption[]>(() => [
    { code: 'auto', label: t('translator.autoDetect'), short: t('translator.langShort.auto') },
    { code: 'zh-CN', label: t('translator.languages.zhCN'), short: t('translator.langShort.zh') },
    { code: 'en', label: t('translator.languages.en'), short: t('translator.langShort.en') },
    { code: 'ja', label: t('translator.languages.ja'), short: t('translator.langShort.ja') },
    { code: 'ko', label: t('translator.languages.ko'), short: t('translator.langShort.ko') },
    { code: 'fr', label: t('translator.languages.fr'), short: t('translator.langShort.fr') },
    { code: 'de', label: t('translator.languages.de'), short: t('translator.langShort.de') },
    { code: 'es', label: t('translator.languages.es'), short: t('translator.langShort.es') },
    { code: 'ru', label: t('translator.languages.ru'), short: t('translator.langShort.ru') },
  ]);

  const quickLangs = computed(() => [
    { code: 'zh-CN', label: t('translator.langShort.zh') },
    { code: 'en', label: t('translator.langShort.en') },
    { code: 'ja', label: t('translator.langShort.ja') },
    { code: 'ko', label: t('translator.langShort.ko') },
    { code: 'fr', label: t('translator.langShort.fr') },
    { code: 'de', label: t('translator.langShort.de') },
  ]);

  const sourceLangOptions = computed(() => languages.value.map(l => ({ value: l.code, label: l.label })));

  const targetLangOptions = computed(() =>
    languages.value.filter(l => l.code !== 'auto').map(l => ({ value: l.code, label: l.label })),
  );

  const effectiveLanguages = computed(() => resolveEffectiveLanguages(sourceLang.value, targetLang.value, input.value));

  const effectiveSource = computed(() => effectiveLanguages.value.source);
  const effectiveTarget = computed(() => effectiveLanguages.value.target);

  const isSingleEnglishWord = computed(() => {
    const trimmed = input.value.trim();
    return /^[a-z\s'-]{1,40}$/i.test(trimmed) && trimmed.split(/\s+/).length <= 2;
  });

  function swapLangs(): void {
    const temp = input.value;
    input.value = result.value;
    result.value = temp;

    const { newSource, newTarget } = swapLanguages(
      sourceLang.value,
      targetLang.value,
      effectiveSource.value,
      effectiveTarget.value,
    );
    sourceLang.value = newSource;
    targetLang.value = newTarget;
  }

  return {
    sourceLang,
    targetLang,
    languages,
    quickLangs,
    sourceLangOptions,
    targetLangOptions,
    effectiveSource,
    effectiveTarget,
    isSingleEnglishWord,
    swapLangs,
  };
}
