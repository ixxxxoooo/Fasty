<!-- @author ixxxxoooo -->
<!-- 词典搜索历史面板 -->
<script setup lang="ts">
import { Clock, Trash2, X } from 'lucide-vue-next';

defineProps<{
  history: string[]
}>();

const emit = defineEmits<{
  select: [item: string]
  remove: [item: string, event: Event]
  clear: []
}>();
</script>

<template>
  <div class="dict-history-panel">
    <div class="history-panel-header">
      <div class="history-title">
        <Clock :size="13" />
        <span>{{ $t('dictionary.recentSearches') }}</span>
      </div>
      <button class="clear-history-btn" :title="$t('dictionary.clearHistory')" @click="emit('clear')">
        <Trash2 :size="12" />
        <span>{{ $t('dictionary.clearHistory') }}</span>
      </button>
    </div>

    <div class="history-list">
      <div v-for="item in history" :key="item" class="history-item" @click="emit('select', item)">
        <span class="history-text">{{ item }}</span>
        <button class="history-del-btn" :title="$t('common.delete')" @click="emit('remove', item, $event)">
          <X :size="12" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dict-history-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.history-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px 6px;
  border-bottom: 0.5px solid var(--color-separator);
}

.history-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-text-secondary);
}

.clear-history-btn {
  display: flex;
  align-items: center;
  gap: 3px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  cursor: pointer;
  padding: 2px 5px;
  border-radius: var(--radius-sm);
  transition: all var(--duration-normal);
}

.clear-history-btn:hover {
  color: var(--color-error);
  background: color-mix(in srgb, var(--color-error) 8%, transparent);
}

.history-list {
  display: flex;
  flex-direction: column;
  padding: 6px;
  gap: 2px;
  overflow-y: auto;
}

.history-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: var(--text-base);
  color: var(--color-text-primary);
  cursor: pointer;
  transition: all 0.12s ease;
}

.history-item:hover {
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  color: var(--color-accent);
}

.history-text {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-del-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  padding: 0;
  opacity: 0;
  transition: opacity var(--duration-normal);
}

.history-item:hover .history-del-btn {
  opacity: 1;
}

.history-del-btn:hover {
  background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  color: var(--color-text-primary);
}
</style>
