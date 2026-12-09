<!-- @author ixxxxoooo -->
<script setup lang="ts">
// 启动器底部键盘提示条：低对比、不抢视觉，帮助用户发现核心快捷键
</script>

<template>
  <footer class="search-footer" aria-hidden="true">
    <span class="hint"><kbd>↑</kbd><kbd>↓</kbd>{{ $t('launcher.hintNavigate') }}</span>
    <span class="hint"><kbd>↵</kbd>{{ $t('launcher.hintOpen') }}</span>
    <span class="hint"><kbd>⌘K</kbd>{{ $t('launcher.hintActions') }}</span>
    <span class="hint"><kbd>esc</kbd>{{ $t('launcher.hintClose') }}</span>
  </footer>
</template>

<style scoped>
.search-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-8);
  flex-shrink: 0;
  padding: var(--space-3) var(--space-8);
  border-top: 0.5px solid var(--color-separator);
  background: var(--color-bg-secondary);
  color: var(--color-text-tertiary);
  font-size: var(--text-xs);
  user-select: none;
}

.hint {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  box-shadow:
    inset 0 0 0 0.5px var(--color-border),
    0 1px 0 var(--color-separator);
  color: var(--color-text-secondary);
  font-family: var(--font-sans);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
}

.hint kbd + kbd {
  margin-left: calc(-1 * var(--space-1));
}

.hint kbd:last-of-type {
  margin-right: var(--space-2);
}
</style>
