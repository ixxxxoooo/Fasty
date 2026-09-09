<!-- @author ixxxxoooo -->
<!-- 词典右侧详情面板 -->
<script setup lang="ts">
import type { CopiedField } from '../composables/useDictionaryClipboard';
import type { TtsLang } from '../composables/useDictionaryTts';
import type { ParsedDefinition } from '../dictionaryParseUtils';
import type { WordDefinition } from '@/services/tauri';
import DictionaryDefinitionsSection from './DictionaryDefinitionsSection.vue';
import DictionaryNotFoundState from './DictionaryNotFoundState.vue';
import DictionaryWelcomeState from './DictionaryWelcomeState.vue';
import DictionaryWordHeader from './DictionaryWordHeader.vue';

defineProps<{
  currentResult: WordDefinition | null
  hasSearched: boolean
  searchWord: string
  parsedDefinitions: ParsedDefinition[]
  extractedExamples: string[]
  lemmaTip: string | null
  isSpeaking: boolean
  copiedField: CopiedField
}>();

const emit = defineEmits<{
  pronounce: [word: string, lang?: TtsLang]
  copy: [type: 'word' | 'definition', text: string]
  goToTranslator: []
}>();
</script>

<template>
  <section class="dict-detail-panel">
    <div v-if="currentResult" class="dict-detail-content">
      <DictionaryWordHeader
        :result="currentResult"
        :lemma-tip="lemmaTip"
        :is-speaking="isSpeaking"
        :copied-field="copiedField"
        @pronounce="(word, lang) => emit('pronounce', word, lang)"
        @copy="(type, text) => emit('copy', type, text)"
      />
      <DictionaryDefinitionsSection :definitions="parsedDefinitions" :examples="extractedExamples" />
    </div>

    <DictionaryNotFoundState
      v-else-if="hasSearched && searchWord"
      :search-word="searchWord"
      @go-to-translator="emit('goToTranslator')"
    />

    <DictionaryWelcomeState v-else />
  </section>
</template>

<style scoped>
.dict-detail-panel {
  flex: 1;
  background: color-mix(in srgb, var(--color-bg-primary) 85%, transparent);
  backdrop-filter: blur(20px);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-lg);
  padding: 16px 20px;
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

.dict-detail-content {
  display: flex;
  flex-direction: column;
  height: 100%;
}
</style>
