<!-- @author ixxxxoooo -->
<!-- 词典未找到结果状态 -->
<script setup lang="ts">
import { BookOpen, Languages } from 'lucide-vue-next';

defineProps<{
  searchWord: string
}>();

const emit = defineEmits<{
  goToTranslator: []
}>();
</script>

<template>
  <div class="dict-empty-state">
    <div class="dict-empty-icon">
      <BookOpen :size="40" />
    </div>
    <p class="dict-empty-title">
      {{ $t('dictionary.notFound') }}
    </p>
    <p class="dict-empty-sub">
      "{{ searchWord }}"
    </p>
    <button class="dict-transfer-btn" @click="emit('goToTranslator')">
      <Languages :size="14" />
      <span>{{ $t('superPanel.action.openInTranslator') }}</span>
    </button>
  </div>
</template>

<style scoped>
.dict-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 40px 20px;
  text-align: center;
}

.dict-empty-icon {
  color: var(--color-text-tertiary);
  margin-bottom: 12px;
}

.dict-empty-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 0 0 4px;
}

.dict-empty-sub {
  font-size: var(--text-base);
  color: var(--color-text-tertiary);
  margin: 0 0 16px;
  font-style: italic;
}

.dict-transfer-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  background: var(--color-accent);
  color: var(--color-bg-primary);
  border: none;
  border-radius: var(--radius-md);
  font-size: var(--text-base);
  font-weight: 500;
  cursor: pointer;
  transition: all var(--duration-normal);
}

.dict-transfer-btn:hover {
  background: var(--color-accent-hover);
}
</style>
