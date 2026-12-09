<!-- @author ixxxxoooo -->
<!-- 翻译助手多源对照网格 -->
<script setup lang="ts">
import type { AiStyle } from '../types';
import { Bot, Check, Copy, Globe, Loader2, Volume2 } from 'lucide-vue-next';

defineProps<{
  compareFreeResult: string
  compareAiResult: string
  aiStyle: AiStyle
  isTranslating: boolean
  copiedField: string
}>();

const emit = defineEmits<{
  speakFree: []
  speakAi: []
  copyFree: []
  copyAi: []
}>();
</script>

<template>
  <div class="compare-grid">
    <div class="t-card compare-card">
      <div class="t-card-header">
        <div class="source-tag free">
          <Globe :size="11" /> MyMemory
        </div>
        <div class="header-tools">
          <button class="card-action-btn" :disabled="!compareFreeResult" @click="emit('speakFree')">
            <Volume2 :size="12" />
          </button>
          <button class="card-action-btn" :disabled="!compareFreeResult" @click="emit('copyFree')">
            <Check v-if="copiedField === 'compareFree'" :size="12" class="text-success" />
            <Copy v-else :size="12" />
          </button>
        </div>
      </div>
      <div class="compare-content">
        <div v-if="isTranslating" class="loading-state">
          <Loader2 :size="14" class="spin" />
          <span>{{ $t('translator.translating') }}</span>
        </div>
        <p v-else class="result-text">
          {{ compareFreeResult || $t('translator.resultPlaceholder') }}
        </p>
      </div>
    </div>

    <div class="t-card compare-card">
      <div class="t-card-header">
        <div class="source-tag ai">
          <Bot :size="11" /> AI ({{ aiStyle }})
        </div>
        <div class="header-tools">
          <button class="card-action-btn" :disabled="!compareAiResult" @click="emit('speakAi')">
            <Volume2 :size="12" />
          </button>
          <button class="card-action-btn" :disabled="!compareAiResult" @click="emit('copyAi')">
            <Check v-if="copiedField === 'compareAi'" :size="12" class="text-success" />
            <Copy v-else :size="12" />
          </button>
        </div>
      </div>
      <div class="compare-content">
        <div v-if="isTranslating" class="loading-state">
          <Loader2 :size="14" class="spin" />
          <span>{{ $t('translator.translating') }}</span>
        </div>
        <p v-else class="result-text">
          {{ compareAiResult || $t('translator.resultPlaceholder') }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './translatorShared.css';

.compare-grid {
  flex: 1.2;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  min-height: 0;
}

.compare-card {
  background: var(--color-bg-secondary);
}

.source-tag {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-xs);
  font-weight: 500;
}

.source-tag.free {
  color: #3b82f6;
}

.source-tag.ai {
  color: #8b5cf6;
}

.compare-content {
  flex: 1;
  padding: 8px 10px;
  overflow-y: auto;
}

.loading-state {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.result-text {
  margin: 0;
  font-size: var(--text-sm);
  line-height: 1.6;
  white-space: pre-wrap;
}
</style>
