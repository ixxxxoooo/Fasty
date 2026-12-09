<!-- @author ixxxxoooo -->
<!-- 词典词条标头：单词、音标、发音与复制操作 -->
<script setup lang="ts">
import type { CopiedField } from '../composables/useDictionaryClipboard';
import type { TtsLang } from '../composables/useDictionaryTts';
import type { WordDefinition } from '../types';
import { Check, Copy, Volume2 } from 'lucide-vue-next';

defineProps<{
  result: WordDefinition
  lemmaTip: string | null
  isSpeaking: boolean
  copiedField: CopiedField
}>();

const emit = defineEmits<{
  pronounce: [word: string, lang?: TtsLang]
  copy: [type: 'word' | 'definition', text: string]
}>();
</script>

<template>
  <div class="dict-word-header">
    <div class="dict-word-info">
      <h1 class="dict-word-text selectable-text">
        {{ result.word }}
      </h1>

      <template v-if="result.phonetic_en || result.phonetic_us">
        <div v-if="result.phonetic_en" class="dict-phonetic-chip">
          <span class="chip-lang">{{ $t('dictionary.phoneticEn') }}</span>
          <span class="chip-text">/{{ result.phonetic_en }}/</span>
          <button
            class="chip-voice-btn"
            :title="`${$t('dictionary.pronounce')} (${$t('dictionary.phoneticEn')})`"
            @click="emit('pronounce', result.word, 'en-GB')"
          >
            <Volume2 :size="12" />
          </button>
        </div>
        <div v-if="result.phonetic_us" class="dict-phonetic-chip">
          <span class="chip-lang">{{ $t('dictionary.phoneticUs') }}</span>
          <span class="chip-text">/{{ result.phonetic_us }}/</span>
          <button
            class="chip-voice-btn"
            :title="`${$t('dictionary.pronounce')} (${$t('dictionary.phoneticUs')})`"
            @click="emit('pronounce', result.word, 'en-US')"
          >
            <Volume2 :size="12" />
          </button>
        </div>
      </template>

      <template v-else-if="result.phonetic">
        <div class="dict-phonetic-badge">
          <span>/{{ result.phonetic }}/</span>
        </div>
        <button
          class="dict-voice-btn"
          :class="{ 'is-speaking': isSpeaking }"
          :title="$t('dictionary.pronounce')"
          @click="emit('pronounce', result.word)"
        >
          <Volume2 :size="16" />
        </button>
      </template>

      <span v-if="lemmaTip" class="dict-lemma-tip">
        {{ $t('dictionary.lemmaHint', { lemma: lemmaTip }) }}
      </span>
    </div>

    <div class="dict-action-btns">
      <button
        class="dict-pill-btn"
        :title="$t('dictionary.copyWordTooltip')"
        @click="emit('copy', 'word', result.word)"
      >
        <Check v-if="copiedField === 'word'" :size="13" class="text-success" />
        <Copy v-else :size="13" />
        <span>{{ copiedField === 'word' ? $t('common.copied') : $t('dictionary.copyWord') }}</span>
      </button>
      <button
        class="dict-pill-btn"
        :title="$t('dictionary.copyDefinitionTooltip')"
        @click="emit('copy', 'definition', result.definition)"
      >
        <Check v-if="copiedField === 'definition'" :size="13" class="text-success" />
        <Copy v-else :size="13" />
        <span>{{ copiedField === 'definition' ? $t('common.copied') : $t('dictionary.copyDefinition') }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
@import './dictionaryShared.css';

.dict-word-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 0.5px solid var(--color-separator);
  padding-bottom: 12px;
  margin-bottom: 12px;
  flex-shrink: 0;
}

.dict-word-info {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 8px;
  min-width: 0;
}

.dict-word-text {
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.5px;
  color: var(--color-text-primary);
  margin: 0;
  font-family: var(--font-sans);
  line-height: 1.2;
}

.dict-phonetic-badge {
  display: inline-flex;
  align-items: center;
  font-size: var(--text-base);
  font-weight: 500;
  color: var(--color-text-secondary);
  font-style: normal;
  font-family: var(--font-sans);
  letter-spacing: 0.3px;
  background: color-mix(in srgb, var(--color-text-primary) 5%, transparent);
  padding: 2px 8px;
  border-radius: 6px;
  white-space: nowrap;
}

.dict-voice-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 0.5px solid var(--color-separator);
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  color: var(--color-accent);
  cursor: pointer;
  flex-shrink: 0;
  transition: all var(--duration-normal);
}

.dict-voice-btn:hover {
  background: color-mix(in srgb, var(--color-accent) 18%, transparent);
  transform: scale(1.04);
}

.dict-voice-btn.is-speaking {
  animation: dict-pulse 1s infinite alternate;
  background: var(--color-accent);
  color: var(--color-bg-primary);
}

.dict-lemma-tip {
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
  font-weight: 500;
  white-space: nowrap;
}

.dict-action-btns {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  flex-wrap: nowrap;
}

.dict-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  height: 26px;
  background: color-mix(in srgb, var(--color-text-primary) 4%, transparent);
  border: 0.5px solid var(--color-separator);
  border-radius: 6px;
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-text-secondary);
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  box-sizing: border-box;
  transition: all var(--duration-normal);
}

.dict-pill-btn span {
  white-space: nowrap;
}

.dict-pill-btn:hover {
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  color: var(--color-text-primary);
}

.dict-phonetic-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  background: color-mix(in srgb, var(--color-text-primary) 4%, transparent);
  padding: 3px 8px;
  border-radius: 6px;
}

.chip-lang {
  font-size: var(--text-2xs);
  font-weight: 700;
  color: var(--color-accent);
  text-transform: uppercase;
}

.chip-text {
  font-style: normal;
  font-weight: 500;
  font-family: var(--font-sans);
  letter-spacing: 0.3px;
}

.chip-voice-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: var(--radius-sm);
  border: none;
  background: transparent;
  color: var(--color-accent);
  cursor: pointer;
  padding: 0;
  transition: all 0.12s;
}

.chip-voice-btn:hover {
  background: color-mix(in srgb, var(--color-accent) 15%, transparent);
  transform: scale(1.1);
}
</style>
