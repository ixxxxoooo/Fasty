// @author ixxxxoooo
// 简明英汉词典 — 查询结果展示与音标解析

import type { Ref } from 'vue';
import type { ParsedDefinition } from '../dictionaryParseUtils';
import type { WordDefinition } from '@/services/tauri';
import { computed } from 'vue';
import { computeLemmaTip, extractExamples, isChineseQuery, parseDefinitions } from '../dictionaryParseUtils';

export interface UseDictionaryResultOptions {
  searchWord: Ref<string>
  searchResults: Ref<WordDefinition[]>
  selectedIndex: Ref<number>
}

export interface UseDictionaryResultReturn {
  currentResult: Ref<WordDefinition | null>
  isChineseSearch: Ref<boolean>
  parsedDefinitions: Ref<ParsedDefinition[]>
  extractedExamples: Ref<string[]>
  lemmaTip: Ref<string | null>
}

export function useDictionaryResult(options: UseDictionaryResultOptions): UseDictionaryResultReturn {
  const { searchWord, searchResults, selectedIndex } = options;

  /** 当前选中的词条 */
  const currentResult = computed<WordDefinition | null>(() => {
    if (searchResults.value.length === 0)
      return null;
    const idx = Math.min(Math.max(0, selectedIndex.value), searchResults.value.length - 1);
    return searchResults.value[idx] || null;
  });

  /** 是否处于中文反查模式 */
  const isChineseSearch = computed(() => isChineseQuery(searchWord.value));

  /** 结构化释义条目 */
  const parsedDefinitions = computed<ParsedDefinition[]>(() => {
    if (!currentResult.value?.definition)
      return [];
    return parseDefinitions(currentResult.value.definition);
  });

  /** 提取独立例句列表 */
  const extractedExamples = computed<string[]>(() => {
    if (!currentResult.value)
      return [];
    return extractExamples(currentResult.value);
  });

  /** 词形还原提示 */
  const lemmaTip = computed<string | null>(() => {
    if (!currentResult.value)
      return null;
    return computeLemmaTip(searchWord.value, currentResult.value.word, isChineseSearch.value);
  });

  return {
    currentResult,
    isChineseSearch,
    parsedDefinitions,
    extractedExamples,
    lemmaTip,
  };
}
