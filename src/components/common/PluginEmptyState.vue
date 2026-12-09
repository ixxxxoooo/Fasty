<!-- @author ixxxxoooo -->
<!-- 插件通用空状态 / 加载中占位：图标 + 文案居中展示 -->
<script setup lang="ts">
withDefaults(
  defineProps<{
    /** 是否纵向排列（图标在上，文案在下） */
    vertical?: boolean
  }>(),
  { vertical: false },
);
</script>

<template>
  <div class="plugin-empty-state" :class="{ vertical }">
    <slot name="icon" />
    <slot />
  </div>
</template>

<style scoped>
.plugin-empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  padding: var(--space-12);
  color: var(--color-text-tertiary);
  font-size: var(--text-base);
}
.plugin-empty-state.vertical {
  flex-direction: column;
  gap: var(--space-4);
}
.plugin-empty-state :slotted(.empty-icon) {
  opacity: 0.4;
}
</style>
