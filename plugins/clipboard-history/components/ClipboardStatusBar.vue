<!-- @author ixxxxoooo -->
<!-- 剪贴板历史 — 底部状态栏 -->
<script setup lang="ts">
defineProps<{
  entryCount: number
}>();
</script>

<template>
  <div class="status-bar">
    <span class="status-item">{{ $t('clipboard.recordCount', { n: entryCount }) }}</span>
    <span class="status-hint">
      <kbd>←→</kbd> {{ $t('clipboard.statusSwitchCategory') }} <kbd>↑↓</kbd> {{ $t('clipboard.statusNavigate') }}
      <kbd>↵</kbd> {{ $t('clipboard.statusCopy') }}
      <kbd>{{ $t('clipboard.statusEnter') }} / {{ $t('clipboard.statusDblClick') }}</kbd>
      {{ $t('clipboard.statusPaste') }} <kbd>⌘F</kbd> {{ $t('clipboard.statusFavorite') }} <kbd>⌫</kbd>
      {{ $t('clipboard.statusDelete') }}
    </span>
  </div>
</template>

<style scoped>
.status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 12px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  font-size: 11px;
  flex-shrink: 0;
}
.status-item {
  color: var(--color-text-tertiary);
}
.status-hint {
  display: flex;
  gap: 8px;
  color: var(--color-text-tertiary);
}
.status-hint kbd {
  display: inline-block;
  padding: 0 4px;
  font-size: 10px;
  font-family: var(--font-mono);
  background: var(--color-bg-tertiary);
  border-radius: 2px;
  border: 1px solid var(--color-border);
}
</style>
