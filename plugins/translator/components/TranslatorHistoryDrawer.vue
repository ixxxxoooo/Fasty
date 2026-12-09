<!-- @author ixxxxoooo -->
<!-- 翻译助手历史记录抽屉 -->
<script setup lang="ts">
import type { HistoryItem } from '../types';
import { History, X } from 'lucide-vue-next';

defineProps<{
  visible: boolean
  historyList: HistoryItem[]
}>();

const emit = defineEmits<{
  close: []
  clear: []
  restore: [item: HistoryItem]
}>();
</script>

<template>
  <Transition name="drawer">
    <div v-if="visible" class="history-drawer">
      <div class="drawer-header">
        <div class="drawer-title">
          <History :size="14" />
          <span>{{ $t('translator.history') }}</span>
        </div>
        <div class="drawer-actions">
          <button v-if="historyList.length" class="text-btn danger" @click="emit('clear')">
            {{ $t('translator.clearHistory') }}
          </button>
          <button class="icon-action-btn" @click="emit('close')">
            <X :size="14" />
          </button>
        </div>
      </div>

      <div class="drawer-body">
        <div v-if="!historyList.length" class="history-empty">
          <span>{{ $t('translator.historyEmpty') }}</span>
        </div>
        <div v-for="h in historyList" :key="h.id" class="history-card" @click="emit('restore', h)">
          <div class="h-src">
            {{ h.sourceText }}
          </div>
          <div class="h-res">
            {{ h.resultText }}
          </div>
          <div class="h-meta">
            <span class="h-engine">{{ h.engine }}</span>
            <span class="h-time">{{ new Date(h.timestamp).toLocaleTimeString() }}</span>
          </div>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
@import './translatorShared.css';

.history-drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 240px;
  background: var(--color-bg-primary);
  border-left: 1px solid var(--color-border);
  box-shadow: -4px 0 12px rgba(0, 0, 0, 0.1);
  display: flex;
  flex-direction: column;
  z-index: 40;
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border);
}

.drawer-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-sm);
  font-weight: 600;
}

.drawer-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.text-btn {
  border: none;
  background: transparent;
  font-size: var(--text-xs);
  cursor: pointer;
}

.text-btn.danger {
  color: var(--color-danger, #ef4444);
}

.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.history-empty {
  padding: 20px;
  text-align: center;
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
}

.history-card {
  padding: 8px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all var(--duration-normal);
}

.history-card:hover {
  border-color: var(--color-accent);
}

.h-src {
  font-size: var(--text-sm);
  font-weight: 500;
  margin-bottom: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.h-res {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
  margin-bottom: 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.h-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 9px;
  color: var(--color-text-tertiary);
}

.drawer-enter-active,
.drawer-leave-active {
  transition: transform var(--duration-slow) ease;
}

.drawer-enter-from,
.drawer-leave-to {
  transform: translateX(100%);
}
</style>
