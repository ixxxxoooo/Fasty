<!-- @author ixxxxoooo -->
<!-- 翻译助手输入卡片 -->
<script setup lang="ts">
import type { SpeakingField } from '../types';
import { ClipboardPaste, Volume2, VolumeX, X } from 'lucide-vue-next';

defineProps<{
  input: string
  speakingField: SpeakingField | null
}>();

const emit = defineEmits<{
  'update:input': [value: string]
  'speak': []
  'paste': []
}>();
</script>

<template>
  <div class="t-card input-card">
    <textarea
      :value="input"
      class="t-textarea"
      :placeholder="$t('translator.inputPlaceholder')"
      autofocus
      @input="emit('update:input', ($event.target as HTMLTextAreaElement).value)"
    />
    <div class="t-card-footer">
      <div class="footer-left">
        <button class="footer-btn" :disabled="!input.trim()" :title="$t('translator.speak')" @click="emit('speak')">
          <VolumeX v-if="speakingField === 'input'" :size="13" class="pulse-icon" />
          <Volume2 v-else :size="13" />
          <span>{{ speakingField === 'input' ? $t('translator.listening') : $t('translator.speak') }}</span>
        </button>
        <button class="footer-btn" :title="$t('translator.paste')" @click="emit('paste')">
          <ClipboardPaste :size="13" />
          <span>{{ $t('translator.paste') }}</span>
        </button>
      </div>
      <div class="footer-right">
        <span class="char-count">{{ $t('translator.charCount', { n: input.length }) }}</span>
        <button v-if="input" class="clear-text-btn" @click="emit('update:input', '')">
          <X :size="12" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './translatorShared.css';

.input-card {
  flex: 1;
  min-height: 100px;
}

.t-card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 10px;
  border-top: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
}

.footer-left {
  display: flex;
  align-items: center;
  gap: 6px;
}

.footer-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 3px 6px;
  border-radius: var(--radius-sm);
}

.footer-btn:hover:not(:disabled) {
  background: var(--color-bg-tertiary);
  color: var(--color-accent);
}

.footer-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.footer-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.char-count {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
}

.clear-text-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: none;
  background: var(--color-bg-tertiary);
  color: var(--color-text-tertiary);
  cursor: pointer;
}

.clear-text-btn:hover {
  color: var(--color-text-primary);
}
</style>
