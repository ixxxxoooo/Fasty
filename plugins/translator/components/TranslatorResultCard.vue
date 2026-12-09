<!-- @author ixxxxoooo -->
<!-- 翻译助手标准结果卡片 -->
<script setup lang="ts">
import type { AiStyle, DictEntry, EngineMode, SpeakingField } from '../types';
import { Bot, Check, Copy, Globe, Loader2, Volume2, VolumeX } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';
import TranslatorDictCard from './TranslatorDictCard.vue';

defineProps<{
  engine: EngineMode
  aiStyle: AiStyle
  result: string
  isTranslating: boolean
  copiedField: string
  speakingField: SpeakingField | null
  dictEntry: DictEntry | null
}>();

const emit = defineEmits<{
  speak: []
  copy: []
  playAudio: [url: string]
}>();

const { t } = useI18n();

function aiStyleLabel(style: AiStyle): string {
  return t(`translator.aiStyle${style.charAt(0).toUpperCase() + style.slice(1)}`);
}
</script>

<template>
  <div class="t-card result-card">
    <div class="t-card-header">
      <div class="badge-group">
        <span v-if="engine === 'ai'" class="engine-badge ai">
          <Bot :size="11" /> {{ $t('translator.aiTranslateBadge') }} ·
          {{ aiStyleLabel(aiStyle) }}
        </span>
        <span v-else class="engine-badge free"> <Globe :size="11" /> MyMemory </span>
        <span v-if="isTranslating" class="translating-indicator">
          <Loader2 :size="12" class="spin" /> {{ $t('translator.translating') }}
        </span>
      </div>

      <div class="header-tools">
        <button
          class="card-action-btn"
          :disabled="!result.trim()"
          :title="$t('translator.speak')"
          @click="emit('speak')"
        >
          <VolumeX v-if="speakingField === 'result'" :size="13" class="pulse-icon" />
          <Volume2 v-else :size="13" />
        </button>
        <button
          class="card-action-btn copy-main-btn"
          :disabled="!result"
          :title="$t('translator.copy')"
          @click="emit('copy')"
        >
          <Check v-if="copiedField === 'result'" :size="13" class="text-success" />
          <Copy v-else :size="13" />
          <span>{{ copiedField === 'result' ? $t('common.copied') : $t('translator.copy') }}</span>
        </button>
      </div>
    </div>

    <textarea
      :value="result"
      class="t-textarea result-area"
      readonly
      :placeholder="$t('translator.resultPlaceholder')"
    />

    <TranslatorDictCard v-if="dictEntry" :dict-entry="dictEntry" @play-audio="emit('playAudio', $event)" />
  </div>
</template>

<style scoped>
@import './translatorShared.css';

.result-card {
  flex: 1.2;
  min-height: 120px;
  background: var(--color-bg-secondary);
}

.t-textarea.result-area {
  font-size: var(--text-base);
}

.badge-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.engine-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-xs);
  font-weight: 500;
  padding: 2px 7px;
  border-radius: var(--radius-sm);
}

.engine-badge.free {
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
}

.engine-badge.ai {
  background: rgba(139, 92, 246, 0.12);
  color: #8b5cf6;
}

.translating-indicator {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}
</style>
