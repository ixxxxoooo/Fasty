<!-- @author ixxxxoooo -->
<!-- 翻译助手 AI 风格选择栏 -->
<script setup lang="ts">
import type { AiStyle } from '../types';
import { Sparkles } from 'lucide-vue-next';

defineProps<{
  aiStyle: AiStyle
}>();

const emit = defineEmits<{
  'update:aiStyle': [value: AiStyle]
}>();
</script>

<template>
  <div class="ai-style-bar">
    <span class="style-label"><Sparkles :size="11" /> {{ $t('translator.aiModeLabel') }}</span>
    <div class="style-chips">
      <button class="chip-btn" :class="[{ active: aiStyle === 'direct' }]" @click="emit('update:aiStyle', 'direct')">
        {{ $t('translator.aiStyleDirect') }}
      </button>
      <button class="chip-btn" :class="[{ active: aiStyle === 'polish' }]" @click="emit('update:aiStyle', 'polish')">
        {{ $t('translator.aiStylePolish') }}
      </button>
      <button
        class="chip-btn"
        :class="[{ active: aiStyle === 'academic' }]"
        @click="emit('update:aiStyle', 'academic')"
      >
        {{ $t('translator.aiStyleAcademic') }}
      </button>
      <button class="chip-btn" :class="[{ active: aiStyle === 'casual' }]" @click="emit('update:aiStyle', 'casual')">
        {{ $t('translator.aiStyleCasual') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.ai-style-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
  flex-shrink: 0;
}

.style-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  font-weight: 500;
}

.style-chips {
  display: flex;
  align-items: center;
  gap: 4px;
}

.chip-btn {
  padding: 2px 8px;
  font-size: var(--text-xs);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all var(--duration-normal) ease;
}

.chip-btn.active {
  background: var(--color-accent);
  color: var(--color-on-accent);
}

.chip-btn:hover:not(.active) {
  background: var(--color-bg-tertiary);
}
</style>
