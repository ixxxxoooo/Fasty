<!-- @author ixxxxoooo -->
<!-- 词典左侧主列表面板 -->
<script setup lang="ts">
import type { WordDefinition } from '../types';
import { BookOpen } from 'lucide-vue-next';
import DictionaryCandidateList from './DictionaryCandidateList.vue';
import DictionaryHistoryPanel from './DictionaryHistoryPanel.vue';

defineProps<{
  searchWord: string
  searchResults: WordDefinition[]
  selectedIndex: number
  hasSearched: boolean
  searchHistory: string[]
}>();

const emit = defineEmits<{
  selectEntry: [index: number]
  selectHistory: [item: string]
  clearHistory: []
  removeHistoryItem: [item: string, event: Event]
}>();
</script>

<template>
  <aside class="dict-master-panel">
    <DictionaryCandidateList
      v-if="searchWord && searchResults.length > 0"
      :results="searchResults"
      :selected-index="selectedIndex"
      @select="emit('selectEntry', $event)"
    />

    <div v-else-if="searchWord && hasSearched && searchResults.length === 0" class="dict-no-match-aside">
      <BookOpen :size="24" class="text-muted" />
      <span>{{ $t('dictionary.noMatchesFound') }}</span>
    </div>

    <DictionaryHistoryPanel
      v-else-if="searchHistory.length > 0"
      :history="searchHistory"
      @select="emit('selectHistory', $event)"
      @remove="(item, event) => emit('removeHistoryItem', item, event)"
      @clear="emit('clearHistory')"
    />

    <div v-else class="dict-empty-aside">
      <BookOpen :size="32" class="text-muted" />
      <span class="empty-hint">{{ $t('dictionary.noHistory') }}</span>
    </div>
  </aside>
</template>

<style scoped>
@import './dictionaryShared.css';

.dict-master-panel {
  width: 260px;
  flex-shrink: 0;
  background: color-mix(in srgb, var(--color-bg-primary) 65%, transparent);
  border: 0.5px solid var(--color-separator);
  border-radius: var(--radius-lg);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.dict-no-match-aside,
.dict-empty-aside {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 30px 16px;
  gap: 8px;
  color: var(--color-text-tertiary);
  font-size: var(--text-sm);
}
</style>
