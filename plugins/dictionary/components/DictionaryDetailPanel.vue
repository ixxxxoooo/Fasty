<!-- @author ixxxxoooo -->
<!-- 词典右侧详情面板 -->
<script setup lang="ts">
import type { CopiedField } from '../composables/useDictionaryClipboard';
import type { OnlineState } from '../composables/useDictionaryOnline';
import type { TtsLang } from '../composables/useDictionaryTts';
import type { ParsedDefinition } from '../dictionaryParseUtils';
import type { OnlineDetail, WordDefinition } from '../types';
import { computed } from 'vue';
import DictionaryDefinitionsSection from './DictionaryDefinitionsSection.vue';
import DictionaryNotFoundState from './DictionaryNotFoundState.vue';
import DictionaryOnlineSection from './DictionaryOnlineSection.vue';
import DictionaryWelcomeState from './DictionaryWelcomeState.vue';
import DictionaryWordHeader from './DictionaryWordHeader.vue';

const props = defineProps<{
  currentResult: WordDefinition | null
  hasSearched: boolean
  searchWord: string
  parsedDefinitions: ParsedDefinition[]
  extractedExamples: string[]
  lemmaTip: string | null
  isSpeaking: boolean
  copiedField: CopiedField
  onlineDetail: OnlineDetail | null
  onlineState: OnlineState
}>();

const emit = defineEmits<{
  pronounce: [word: string, lang?: TtsLang]
  copy: [type: 'word' | 'definition', text: string]
  goToTranslator: []
  retryOnline: []
  lookup: [word: string]
}>();

/** 离线词条缺音标时，用在线音标补全标头 */
const headerResult = computed<WordDefinition | null>(() => {
  const r = props.currentResult;
  const o = props.onlineDetail;
  if (!r || !o || r.phonetic || r.phonetic_en || r.phonetic_us)
    return r;
  return { ...r, phonetic_en: o.phoneticUk, phonetic_us: o.phoneticUs };
});

/** 离线无释义（如在线联想候选）时，改用有道释义 */
const effectiveDefinitions = computed<ParsedDefinition[]>(() => {
  if (props.parsedDefinitions.length > 0 && props.currentResult?.definition !== props.currentResult?.brief_cn)
    return props.parsedDefinitions;
  const online = props.onlineDetail?.meanings ?? [];
  if (online.length === 0)
    return props.parsedDefinitions;
  return online.map(m => ({ pos: m.pos || undefined, meaning: m.text }));
});
</script>

<template>
  <section class="dict-detail-panel">
    <div v-if="currentResult && headerResult" class="dict-detail-content">
      <DictionaryWordHeader
        :result="headerResult"
        :lemma-tip="lemmaTip"
        :is-speaking="isSpeaking"
        :copied-field="copiedField"
        @pronounce="(word, lang) => emit('pronounce', word, lang)"
        @copy="(type, text) => emit('copy', type, text)"
      />
      <DictionaryDefinitionsSection :definitions="effectiveDefinitions" :examples="extractedExamples">
        <DictionaryOnlineSection
          :detail="onlineDetail"
          :state="onlineState"
          @retry="emit('retryOnline')"
          @lookup="(word) => emit('lookup', word)"
        />
      </DictionaryDefinitionsSection>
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
  border: 0.5px solid var(--color-separator);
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
