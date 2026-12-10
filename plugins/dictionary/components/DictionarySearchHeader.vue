<!-- @author ixxxxoooo -->
<!-- 词典顶部搜索栏与模式徽章 -->
<script setup lang="ts">
import { Globe, Languages, Search, Sparkles, X } from 'lucide-vue-next';
import { ref } from 'vue';

defineProps<{
  searchWord: string
  isChineseSearch: boolean
  hasSearched: boolean
  resultCount: number
  onlineEnabled: boolean
}>();

const emit = defineEmits<{
  'update:searchWord': [value: string]
  'input': []
  'clear': []
  'selectNext': []
  'selectPrev': []
  'enter': []
  'toggleOnline': []
}>();

const inputRef = ref<HTMLInputElement | null>(null);

defineExpose({
  focusInput: () => inputRef.value?.focus(),
});
</script>

<template>
  <header class="dict-header">
    <div class="dict-search-wrapper">
      <Search :size="16" class="dict-search-icon" />
      <input
        ref="inputRef"
        :value="searchWord"
        type="text"
        class="dict-search-input"
        :placeholder="$t('dictionary.searchPlaceholder')"
        spellcheck="false"
        autofocus
        @input="
          emit('update:searchWord', ($event.target as HTMLInputElement).value);
          emit('input');
        "
        @keydown.down.prevent="emit('selectNext')"
        @keydown.up.prevent="emit('selectPrev')"
        @keydown.enter="emit('enter')"
      >
      <button v-if="searchWord" class="dict-clear-btn" :title="$t('common.clear')" @click="emit('clear')">
        <X :size="14" />
      </button>
    </div>

    <button
      class="dict-online-toggle"
      :class="{ active: onlineEnabled }"
      :title="$t(onlineEnabled ? 'dictionary.online.toggleOn' : 'dictionary.online.toggleOff')"
      @click="emit('toggleOnline')"
    >
      <Globe :size="14" />
    </button>

    <div v-if="isChineseSearch" class="dict-mode-badge chinese" :title="$t('dictionary.reverseLookup')">
      <Languages :size="12" />
      <span>{{ $t('dictionary.reverseLookup') }}</span>
    </div>
    <div
      v-else-if="hasSearched && resultCount > 0"
      class="dict-mode-badge matches"
      :title="$t('dictionary.fuzzyMatches', { count: resultCount })"
    >
      <Sparkles :size="12" />
      <span>{{ $t('dictionary.fuzzyMatches', { count: resultCount }) }}</span>
    </div>
    <div v-else class="dict-mode-badge default" :title="$t('dictionary.offlineSpeedHint')">
      <Sparkles :size="12" class="sparkle-icon" />
      <span>{{ $t(onlineEnabled ? 'dictionary.hybridHint' : 'dictionary.offlineSpeedHint') }}</span>
    </div>
  </header>
</template>

<style scoped>
.dict-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  flex-shrink: 0;
}

.dict-search-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  background: color-mix(in srgb, var(--color-text-primary) 4%, transparent);
  border: 0.5px solid var(--color-separator);
  border-radius: 10px;
  padding: 0 12px;
  transition: all var(--duration-slow) ease;
}

.dict-search-wrapper:focus-within {
  background: var(--color-bg-primary);
  border-color: var(--color-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 15%, transparent);
}

.dict-search-icon {
  color: var(--color-text-tertiary);
  margin-right: 8px;
  flex-shrink: 0;
}

.dict-search-input {
  flex: 1;
  height: 36px;
  border: none;
  outline: none;
  background: transparent;
  font-size: var(--text-md);
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  user-select: text;
}

.dict-clear-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: none;
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  color: var(--color-text-secondary);
  cursor: pointer;
  padding: 0;
  transition: all var(--duration-normal);
}

.dict-clear-btn:hover {
  background: color-mix(in srgb, var(--color-text-primary) 15%, transparent);
  color: var(--color-text-primary);
}

.dict-mode-badge {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: var(--text-xs);
  font-weight: 500;
  padding: 5px 10px;
  border-radius: var(--radius-xl);
  white-space: nowrap;
  flex-shrink: 0;
  transition: all var(--duration-slow) ease;
}

.dict-mode-badge.default {
  color: var(--color-success);
  background: color-mix(in srgb, var(--color-success) 10%, transparent);
}

.dict-mode-badge.chinese {
  color: color-mix(in srgb, var(--color-accent) 45%, var(--color-text-primary));
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  font-weight: 600;
}

.dict-mode-badge.matches {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  font-weight: 600;
}

.sparkle-icon {
  color: var(--color-success);
}

.dict-online-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  transition: background var(--duration-normal) var(--ease-standard);
}

.dict-online-toggle:hover {
  background: var(--color-fill-hover);
}

.dict-online-toggle.active {
  color: var(--color-accent);
  background: var(--color-accent-soft);
}
</style>
