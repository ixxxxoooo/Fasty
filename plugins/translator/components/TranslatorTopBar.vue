<!-- @author ixxxxoooo -->
<!-- 翻译助手顶部操作栏 -->
<script setup lang="ts">
import type { EngineMode } from '../types';
import { ArrowLeftRight, BookOpen, Bot, Columns2, Globe, History, Trash2 } from 'lucide-vue-next';
import AppSelect from '@/components/common/AppSelect.vue';

defineProps<{
  sourceLang: string
  targetLang: string
  sourceLangOptions: Array<{ value: string, label: string }>
  targetLangOptions: Array<{ value: string, label: string }>
  engine: EngineMode
  aiAvailable: boolean
  showHistoryDrawer: boolean
}>();

const emit = defineEmits<{
  'update:sourceLang': [value: string]
  'update:targetLang': [value: string]
  'swapLangs': []
  'selectEngine': [mode: EngineMode]
  'toggleHistory': []
  'clearAll': []
}>();
</script>

<template>
  <header class="t-top-bar">
    <div class="lang-selector-group">
      <AppSelect
        :model-value="sourceLang"
        :options="sourceLangOptions"
        size="sm"
        @update:model-value="emit('update:sourceLang', String($event))"
      />

      <button class="icon-action-btn swap-btn" :title="$t('translator.swap')" @click="emit('swapLangs')">
        <ArrowLeftRight :size="13" />
      </button>

      <AppSelect
        :model-value="targetLang"
        :options="targetLangOptions"
        size="sm"
        @update:model-value="emit('update:targetLang', String($event))"
      />
    </div>

    <div class="engine-segmented-control">
      <button
        class="engine-tab"
        :class="[{ active: engine === 'free' }]"
        :title="$t('translator.engineFree')"
        @click="emit('selectEngine', 'free')"
      >
        <Globe :size="12" />
        <span>MyMemory</span>
      </button>

      <button
        class="engine-tab"
        :class="[{ 'active': engine === 'ai', 'is-warn': !aiAvailable }]"
        :title="aiAvailable ? $t('translator.engineAi') : $t('translator.aiNotConfigured')"
        @click="emit('selectEngine', 'ai')"
      >
        <Bot :size="12" />
        <span>{{ $t('translator.engineAi') }}</span>
        <span v-if="!aiAvailable" class="warn-dot" />
      </button>

      <button
        class="engine-tab"
        :class="[{ active: engine === 'compare' }]"
        :title="$t('translator.engineCompare')"
        @click="emit('selectEngine', 'compare')"
      >
        <Columns2 :size="12" />
        <span>{{ $t('translator.engineCompare') }}</span>
      </button>

      <button
        class="engine-tab"
        :class="[{ active: engine === 'dict' }]"
        :title="$t('translator.engineDict')"
        @click="emit('selectEngine', 'dict')"
      >
        <BookOpen :size="12" />
        <span>{{ $t('translator.engineDict') }}</span>
      </button>
    </div>

    <div class="top-actions">
      <button
        class="icon-action-btn"
        :class="[{ active: showHistoryDrawer }]"
        :title="$t('translator.history')"
        @click="emit('toggleHistory')"
      >
        <History :size="14" />
      </button>
      <button class="icon-action-btn" :title="$t('translator.clear')" @click="emit('clearAll')">
        <Trash2 :size="14" />
      </button>
    </div>
  </header>
</template>

<style scoped>
@import './translatorShared.css';

.t-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-shrink: 0;
}

.lang-selector-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.engine-segmented-control {
  display: flex;
  align-items: center;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 2px;
  gap: 2px;
}

.engine-tab {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  font-size: var(--text-xs);
  font-weight: 500;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all var(--duration-normal) ease;
  position: relative;
}

.engine-tab.active {
  background: var(--color-bg-primary);
  color: var(--color-accent);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}

.engine-tab:hover:not(.active) {
  color: var(--color-text-primary);
}

.warn-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--color-warning, #f59e0b);
}

.top-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
</style>
