<!-- @author ygw -->
<!-- Fasty 根组件 — 窗口容器 -->
<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

const router = useRouter();
let unlistenNavigate: UnlistenFn | null = null;

onMounted(async () => {
  try {
    unlistenNavigate = await listen<string>('navigate', (event) => {
      const payload = event.payload;
      if (payload === 'settings') {
        router.push('/settings');
      }
    });
  } catch {
    // 非 Tauri 环境忽略
  }
});

onUnmounted(() => {
  unlistenNavigate?.();
});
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
  /* 关键：圆角裁剪在最外层 */
  border-radius: var(--radius-xl);
  overflow: hidden;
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
  background: color-mix(in srgb, var(--color-bg-primary) 92%, transparent);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  /* 内容裁剪，防止溢出圆角 */
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-window);
}
</style>
