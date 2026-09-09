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
      <kbd>↑↓</kbd> {{ $t('clipboard.statusNavigate') }} <kbd>↵</kbd> {{ $t('clipboard.statusCopy') }}
      <kbd>{{ $t('clipboard.statusEnter') }} / {{ $t('clipboard.statusDblClick') }}</kbd>
      {{ $t('clipboard.statusPaste') }} <kbd>⌘F</kbd> {{ $t('clipboard.statusFavorite') }} <kbd>⌫</kbd>
      {{ $t('clipboard.statusDelete') }}
    </span>
  </div>
</template>
