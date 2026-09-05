<!-- @author ygw -->
<script setup lang="ts">
import { useKeyboard } from '@/composables/useKeyboard';

/** 全局快捷键：阻止浏览器默认行为 */
useKeyboard([
  {
    key: 'k',
    meta: true,
    handler: () => {},
    preventDefault: true,
  },
]);
</script>

<template>
  <div class="app-wrapper">
    <!-- 顶部拖拽区域 -->
    <div class="drag-region" data-tauri-drag-region />
    <div class="app-container">
      <router-view />
    </div>
  </div>
</template>

<style scoped>
.app-wrapper {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  position: relative;
}

.drag-region {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 12px;
  z-index: 100;
  -webkit-app-region: drag;
}

.app-container {
  width: 100%;
  height: 100%;
  border-radius: var(--radius-xl);
  background: color-mix(in srgb, var(--color-bg-primary) 85%, transparent);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border-light);
  box-shadow: var(--shadow-window);
}
</style>
