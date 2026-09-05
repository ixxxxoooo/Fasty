<!-- @author ygw -->
<!-- 窗口拖拽条 — 顶部可见拖拽区域，使用显式 startDragging() -->
<script setup lang="ts">
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';

/**
 * 鼠标按下时启动窗口拖拽
 * 使用 Tauri window.startDragging() API 而非 CSS -webkit-app-region
 * 这在 macOS transparent 窗口下更可靠
 */
async function handleMouseDown(e: MouseEvent) {
  // 只响应左键
  if (e.button !== 0) return;
  // 不处理按钮点击
  if ((e.target as HTMLElement).closest('button')) return;
  try {
    const win = getCurrentWebviewWindow();
    await win.startDragging();
  } catch {
    // 非 Tauri 环境忽略
  }
}
</script>

<template>
  <div class="drag-bar" @mousedown="handleMouseDown">
    <slot />
  </div>
</template>

<style scoped>
.drag-bar {
  width: 100%;
  height: 28px;
  display: flex;
  align-items: center;
  cursor: grab;
  user-select: none;
  flex-shrink: 0;
}

.drag-bar:active {
  cursor: grabbing;
}
</style>
