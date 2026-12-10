<!-- @author ixxxxoooo -->
<!-- 词典结构化释义与例句区域 -->
<script setup lang="ts">
import type { ParsedDefinition } from '../dictionaryParseUtils';
import { BookOpen } from 'lucide-vue-next';

defineProps<{
  definitions: ParsedDefinition[]
  examples: string[]
}>();
</script>

<template>
  <div class="dict-definitions-scroll">
    <div class="dict-definitions-list">
      <div v-for="item in definitions" :key="`${item.pos ?? ''}-${item.meaning}`" class="dict-def-row">
        <span v-if="item.pos" class="dict-pos-tag">{{ item.pos }}</span>
        <span class="dict-meaning-text selectable-text">{{ item.meaning }}</span>
      </div>
    </div>

    <div v-if="examples.length > 0" class="dict-examples-section">
      <div class="examples-header">
        <BookOpen :size="13" class="text-accent" />
        <span>{{ $t('dictionary.examples') }}</span>
      </div>
      <div class="examples-list">
        <div v-for="(ex, eIdx) in examples" :key="`${eIdx}-${ex}`" class="example-row">
          <span class="example-bullet">{{ eIdx + 1 }}.</span>
          <p class="example-content selectable-text">
            {{ ex }}
          </p>
        </div>
      </div>
    </div>

    <slot />
  </div>
</template>

<style scoped>
@import './dictionaryShared.css';

.dict-definitions-scroll {
  flex: 1;
  overflow-y: auto;
  padding-right: 4px;
}

.dict-definitions-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dict-def-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  line-height: 1.6;
}

.dict-pos-tag {
  display: inline-block;
  font-size: var(--text-xs);
  font-weight: 700;
  color: color-mix(in srgb, var(--color-accent) 45%, var(--color-text-primary));
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  font-style: italic;
  flex-shrink: 0;
}

.dict-meaning-text {
  font-size: var(--text-md);
  color: var(--color-text-primary);
}

.dict-examples-section {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 0.5px solid var(--color-separator);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.examples-header {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.examples-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.example-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  background: color-mix(in srgb, var(--color-text-primary) 2%, transparent);
  padding: 8px 12px;
  border-radius: var(--radius-md);
  border-left: 3px solid var(--color-accent);
}

.example-bullet {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.example-content {
  font-size: var(--text-base);
  line-height: 1.5;
  color: var(--color-text-secondary);
  margin: 0;
}
</style>
