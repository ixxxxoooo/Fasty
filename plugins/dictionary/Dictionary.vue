<!-- @author ixxxxoooo -->
<!-- 简明英汉词典 — 纳秒级离线查词、英文模糊匹配、汉英反向查询、原生发音与主从联动布局 -->
<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import DictionaryDetailPanel from './components/DictionaryDetailPanel.vue';
import DictionaryMasterPanel from './components/DictionaryMasterPanel.vue';
import DictionarySearchHeader from './components/DictionarySearchHeader.vue';
import { useDictionaryClipboard } from './composables/useDictionaryClipboard';
import { useDictionaryExternalSync } from './composables/useDictionaryExternalSync';
import { useDictionaryHistory } from './composables/useDictionaryHistory';
import { useDictionaryOnline, useOnlineSwitch } from './composables/useDictionaryOnline';
import { useDictionaryResult } from './composables/useDictionaryResult';
import { useDictionarySearch } from './composables/useDictionarySearch';
import { useDictionaryTts } from './composables/useDictionaryTts';

const router = useRouter();
const pluginData = inject<Record<string, string>>('pluginData', {});

const { searchHistory, loadHistory, saveHistory, clearHistory, removeHistoryItem } = useDictionaryHistory();

const { onlineEnabled, toggleOnline } = useOnlineSwitch();

const searchHeaderRef = ref<InstanceType<typeof DictionarySearchHeader> | null>(null);

function focusInput(): void {
  searchHeaderRef.value?.focusInput();
}

const {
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
} = useDictionarySearch({ saveHistory, onlineEnabled });

const { currentResult, isChineseSearch, parsedDefinitions, extractedExamples, lemmaTip } = useDictionaryResult({
  searchWord,
  searchResults,
  selectedIndex,
});

const currentWord = computed(() => currentResult.value?.word ?? null);
const {
  detail: onlineDetail,
  state: onlineState,
  retry: retryOnline,
} = useDictionaryOnline(currentWord, onlineEnabled);

const { isSpeaking, playPronunciation } = useDictionaryTts({ preferRealVoice: onlineEnabled });
const { copiedField, handleCopy } = useDictionaryClipboard();

useDictionaryExternalSync({
  searchWord,
  doSearch,
  focusInput,
  pluginData,
});

/** 键盘回车：发音或提交搜索 */
function handleEnter(): void {
  if (currentResult.value) {
    saveHistory(currentResult.value.word);
    playPronunciation(currentResult.value.word);
  }
  else if (searchWord.value.trim()) {
    doSearch(searchWord.value.trim(), true);
  }
}

/** 点击历史词汇回填并搜索 */
function selectHistory(item: string): void {
  searchWord.value = item;
  doSearch(item, true);
  focusInput();
}

/** 跳转至翻译助手 */
function goToTranslator(): void {
  router.push({
    path: '/plugin/translator',
    query: {
      text: searchWord.value,
      initialContent: searchWord.value,
    },
  });
}

onMounted(() => {
  loadHistory();
});
</script>

<template>
  <div class="dict-container">
    <DictionarySearchHeader
      ref="searchHeaderRef"
      v-model:search-word="searchWord"
      :is-chinese-search="isChineseSearch"
      :has-searched="hasSearched"
      :result-count="searchResults.length"
      :online-enabled="onlineEnabled"
      @input="handleInputChange"
      @clear="
        clearSearch();
        focusInput();
      "
      @select-next="selectNext"
      @select-prev="selectPrev"
      @enter="handleEnter"
      @toggle-online="toggleOnline"
    />

    <main class="dict-split-layout">
      <DictionaryMasterPanel
        :search-word="searchWord"
        :search-results="searchResults"
        :selected-index="selectedIndex"
        :has-searched="hasSearched"
        :search-history="searchHistory"
        @select-entry="selectEntry"
        @select-history="selectHistory"
        @clear-history="clearHistory"
        @remove-history-item="removeHistoryItem"
      />

      <DictionaryDetailPanel
        :current-result="currentResult"
        :has-searched="hasSearched"
        :search-word="searchWord"
        :parsed-definitions="parsedDefinitions"
        :extracted-examples="extractedExamples"
        :lemma-tip="lemmaTip"
        :is-speaking="isSpeaking"
        :copied-field="copiedField"
        :online-detail="onlineDetail"
        :online-state="onlineState"
        @pronounce="playPronunciation"
        @copy="handleCopy"
        @go-to-translator="goToTranslator"
        @retry-online="retryOnline"
        @lookup="selectHistory"
      />
    </main>
  </div>
</template>

<style scoped>
.dict-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 14px 16px;
  box-sizing: border-box;
  background: transparent;
  user-select: none;
  overflow: hidden;
}

.dict-split-layout {
  display: flex;
  flex: 1;
  gap: 14px;
  min-height: 0;
}
</style>
