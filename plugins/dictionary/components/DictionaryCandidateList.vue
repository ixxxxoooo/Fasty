<!-- @author ixxxxoooo -->
<!-- 词典候选词列表 -->
<script setup lang="ts">
import type { WordDefinition } from '../types';
import { getFirstLineSummary } from '../dictionaryParseUtils';

defineProps<{
  results: WordDefinition[]
  selectedIndex: number
}>();

const emit = defineEmits<{
  select: [index: number]
}>();
</script>

<template>
  <div class="dict-candidate-list">
    <div
      v-for="(item, idx) in results"
      :key="item.word + idx"
      class="dict-candidate-item"
      :class="{ 'is-selected': idx === selectedIndex }"
      @click="emit('select', idx)"
    >
      <div class="candidate-top">
        <span class="candidate-word">{{ item.word }}</span>
        <span v-if="item.phonetic" class="candidate-phonetic">/{{ item.phonetic }}/</span>
      </div>
      <div class="candidate-def-snippet text-truncate" :title="item.brief_cn || item.definition">
        {{ item.brief_cn || getFirstLineSummary(item.definition) }}
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './dictionaryShared.css';

.dict-candidate-list {
  display: flex;
  flex-direction: column;
  padding: 6px;
  gap: 4px;
}

.dict-candidate-item {
  display: flex;
  flex-direction: column;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.12s ease;
  border: 1px solid transparent;
}

.dict-candidate-item:hover {
  background: color-mix(in srgb, var(--color-text-primary) 4%, transparent);
}

.dict-candidate-item.is-selected {
  background: var(--color-accent);
  color: var(--color-bg-primary);
}

.candidate-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}

.candidate-word {
  font-size: var(--text-md);
  font-weight: 600;
  color: inherit;
}

.candidate-phonetic {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  font-style: normal;
  font-family: var(--font-sans);
  letter-spacing: 0.2px;
}

.dict-candidate-item.is-selected .candidate-phonetic {
  color: color-mix(in srgb, var(--color-bg-primary) 85%, transparent);
}

.candidate-def-snippet {
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  margin-top: 2px;
}

.dict-candidate-item.is-selected .candidate-def-snippet {
  color: color-mix(in srgb, var(--color-bg-primary) 90%, transparent);
}
</style>
