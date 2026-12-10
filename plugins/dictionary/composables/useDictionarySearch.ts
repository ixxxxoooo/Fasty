// @author ixxxxoooo
// 简明英汉词典 — 搜索与输入处理

import type { Ref } from 'vue';
import type { WordDefinition } from '../types';
import { onUnmounted, ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { SEARCH_DEBOUNCE_MS } from '../constants';
import { isChineseQuery } from '../dictionaryParseUtils';
import { fetchYoudaoSuggest } from '../youdaoApi';

export interface UseDictionarySearchOptions {
  saveHistory: (word: string) => void
  /** 在线增强是否开启（开启后离线结果不足时用有道联想补充） */
  onlineEnabled: Ref<boolean>
}

export interface UseDictionarySearchReturn {
  searchWord: Ref<string>
  searchResults: Ref<WordDefinition[]>
  selectedIndex: Ref<number>
  hasSearched: Ref<boolean>
  doSearch: (query: string, addToHist?: boolean) => Promise<void>
  handleInputChange: () => void
  clearSearch: () => void
  selectEntry: (index: number) => void
  selectNext: () => void
  selectPrev: () => void
}

/** 中文反查离线结果少于该数量时，补充在线候选 */
const ONLINE_SUPPLEMENT_THRESHOLD = 3;

export function useDictionarySearch(options: UseDictionarySearchOptions): UseDictionarySearchReturn {
  const { saveHistory, onlineEnabled } = options;

  const searchWord = ref('');
  const searchResults = ref<WordDefinition[]>([]);
  const selectedIndex = ref(0);
  const hasSearched = ref(false);
  let searchTimer: ReturnType<typeof setTimeout> | null = null;

  /** 离线结果不足时，用在线联想补充（中文反查需要英文候选，离线为空时补查） */
  async function supplementOnline(q: string, offline: WordDefinition[]): Promise<WordDefinition[]> {
    const need = isChineseQuery(q) ? offline.length < ONLINE_SUPPLEMENT_THRESHOLD : offline.length === 0;
    if (!onlineEnabled.value || !need)
      return offline;
    const online = await fetchYoudaoSuggest(q);
    const known = new Set(offline.map(w => w.word.toLowerCase()));
    return [...offline, ...online.filter(w => !known.has(w.word.toLowerCase()))];
  }

  /** 执行多维搜索（支持前缀、模糊与中文反查） */
  async function doSearch(query: string, addToHist = false): Promise<void> {
    const q = query.trim();
    if (!q) {
      searchResults.value = [];
      hasSearched.value = false;
      selectedIndex.value = 0;
      return;
    }

    hasSearched.value = true;
    try {
      let list = (await fasty.tools.dictSearch(q, 30)) as WordDefinition[];
      list = await supplementOnline(q, list);
      // 输入已变化则丢弃过期结果
      if (q !== searchWord.value.trim() && !addToHist)
        return;
      searchResults.value = list;
      selectedIndex.value = 0;

      if (list.length > 0 && addToHist)
        saveHistory(list[0].word);
    }
    catch (e: unknown) {
      logger.error('dictionary', '搜索词典失败', e);
      searchResults.value = [];
    }
  }

  /** 输入变动处理（轻防抖实时搜索） */
  function handleInputChange(): void {
    if (searchTimer)
      clearTimeout(searchTimer);
    const val = searchWord.value.trim();
    if (!val) {
      searchResults.value = [];
      hasSearched.value = false;
      selectedIndex.value = 0;
      return;
    }
    searchTimer = setTimeout(() => {
      doSearch(val, false);
    }, SEARCH_DEBOUNCE_MS);
  }

  /** 清空输入框 */
  function clearSearch(): void {
    searchWord.value = '';
    searchResults.value = [];
    hasSearched.value = false;
    selectedIndex.value = 0;
  }

  /** 选中某个条目并记录历史 */
  function selectEntry(index: number): void {
    selectedIndex.value = index;
    const item = searchResults.value[index];
    if (item)
      saveHistory(item.word);
  }

  /** 键盘向下切换条目 */
  function selectNext(): void {
    if (searchResults.value.length === 0)
      return;
    selectedIndex.value = (selectedIndex.value + 1) % searchResults.value.length;
  }

  /** 键盘向上切换条目 */
  function selectPrev(): void {
    if (searchResults.value.length === 0)
      return;
    selectedIndex.value = (selectedIndex.value - 1 + searchResults.value.length) % searchResults.value.length;
  }

  onUnmounted(() => {
    if (searchTimer)
      clearTimeout(searchTimer);
  });

  return {
    searchWord,
    searchResults,
    selectedIndex,
    hasSearched,
    doSearch,
    handleInputChange,
    clearSearch,
    selectEntry,
    selectNext,
    selectPrev,
  };
}
