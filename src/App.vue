<!-- @author ygw -->
<!-- Fasty 根组件 — 窗口容器 + 全局主题 + 跨窗口导航 -->
<script setup lang="ts">
import { onMounted, onUnmounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useSettingsStore, type ThemeMode } from '@/stores/settings';
import { logger } from '@/utils/logger';

const router = useRouter();
const route = useRoute();
const settingsStore = useSettingsStore();
let unlistenNavigate: UnlistenFn | null = null;

/**
 * 应用主题到根元素
 * @param theme 主题模式：light | dark | system
 */
function applyTheme(theme: ThemeMode) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
}

/**
 * 应用紧凑模式到根元素
 * @param compact 是否紧凑
 */
function applyCompact(compact: boolean) {
  document.documentElement.classList.toggle('compact', compact);
}

onMounted(async () => {
  logger.info('app', 'Fasty 初始化');
  // 启动时加载设置
  if (!settingsStore.isLoaded) {
    await settingsStore.loadSettings();
  }
  logger.debug('app', `设置已加载: theme=${settingsStore.theme}`);
  applyTheme(settingsStore.theme);
  applyCompact(settingsStore.compactMode);

  // 独立插件窗口入口：/?plugin=<id>
  const standalonePlugin = typeof route.query.plugin === 'string' ? route.query.plugin : '';
  if (standalonePlugin) {
    await router.replace(`/plugin/${encodeURIComponent(standalonePlugin)}`);
  }

  try {
    unlistenNavigate = await listen<string>('navigate', (event) => {
      if (event.payload === 'settings') {
        router.push('/settings');
      }
    });
  } catch {
    // 非 Tauri 环境忽略
  }

  // 独立插件窗口：内容就绪后显示
  if (standalonePlugin) {
    try {
      const win = getCurrentWebviewWindow();
      await win.show();
      await win.setFocus();
    } catch {
      // 非 Tauri 环境忽略
    }
  }
});

watch(
  () => settingsStore.theme,
  (theme) => applyTheme(theme),
);
watch(
  () => settingsStore.compactMode,
  (compact) => applyCompact(compact),
);

onUnmounted(() => {
  unlistenNavigate?.();
});
</script>

<template>
  <div class="app-wrapper">
    <!-- 顶部拖拽区域（仅 launcher 主窗口需要，独立窗口由 PluginView header 拖拽） -->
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
  background: color-mix(in srgb, var(--color-bg-primary) 96%, transparent);
  backdrop-filter: blur(28px);
  -webkit-backdrop-filter: blur(28px);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 0.5px solid var(--color-border-light);
  border-radius: var(--radius-xl);
}
</style>
