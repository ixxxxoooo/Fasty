<!-- @author ixxxxoooo -->
<!-- 翻译助手词典内嵌卡片 -->
<script setup lang="ts">
import type { DictEntry } from '../types';
import { Volume2 } from 'lucide-vue-next';

defineProps<{
  dictEntry: DictEntry
}>();

const emit = defineEmits<{
  playAudio: [url: string]
}>();
</script>

<template>
  <div class="dict-embedded-card">
    <div class="dict-head">
      <div class="dict-word-group">
        <span class="dict-word">{{ dictEntry.word }}</span>
        <span v-if="dictEntry.phonetic" class="dict-phonetic">{{ dictEntry.phonetic }}</span>
      </div>
      <div class="dict-audios">
        <button v-if="dictEntry.audioUk" class="audio-pill" @click="emit('playAudio', dictEntry.audioUk!)">
          <Volume2 :size="11" /> {{ $t('translator.phoneticUk') }}
        </button>
        <button v-if="dictEntry.audioUs" class="audio-pill" @click="emit('playAudio', dictEntry.audioUs!)">
          <Volume2 :size="11" /> {{ $t('translator.phoneticUs') }}
        </button>
      </div>
    </div>

    <div class="dict-meanings">
      <div v-for="m in dictEntry.meanings" :key="m.partOfSpeech" class="meaning-item">
        <span class="pos-badge">{{ m.partOfSpeech }}</span>
        <div class="defs-list">
          <div v-for="def in m.definitions" :key="`${def.definition}-${def.example ?? ''}`" class="def-entry">
            <p class="def-desc">
              {{ def.definition }}
            </p>
            <p v-if="def.example" class="def-example">
              "{{ def.example }}"
            </p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dict-embedded-card {
  margin: 0 10px 10px;
  padding: 8px 12px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  max-height: 140px;
  overflow-y: auto;
}

.dict-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.dict-word-group {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.dict-word {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-accent);
}

.dict-phonetic {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  font-family: monospace;
}

.dict-audios {
  display: flex;
  align-items: center;
  gap: 4px;
}

.audio-pill {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  font-size: var(--text-2xs);
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
  cursor: pointer;
}

.audio-pill:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.dict-meanings {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.meaning-item {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: var(--text-xs);
}

.pos-badge {
  padding: 1px 4px;
  font-size: 9px;
  border-radius: 3px;
  background: rgba(16, 185, 129, 0.12);
  color: #10b981;
  font-weight: 600;
  flex-shrink: 0;
}

.defs-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.def-desc {
  margin: 0;
  color: var(--color-text-primary);
}

.def-example {
  margin: 0;
  color: var(--color-text-tertiary);
  font-style: italic;
}
</style>
