<!-- @author ygw -->
<!-- Fasty 根组件 — 窗口容器 + 全局主题 + 跨窗口导航 -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useSettingsStore, type ThemeMode } from '@/stores/settings';
import { logger } from '@/utils/logger';

const router = useRouter();
const route = useRoute();
const settingsStore = useSettingsStore();
const isPin = computed(() => route.path === '/pin');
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

  try {
    unlistenNavigate = await listen<string>('navigate', (event) => {
      const payload = event.payload;
      if (payload === 'settings') {
        router.push('/settings');
      } else if (payload.startsWith('plugin:')) {
        // 支持格式: plugin:id / plugin:id:command / plugin:id:command?key=val
        const rest = payload.slice('plugin:'.length);
        const qIdx = rest.indexOf('?');
        const pathPart = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
        const queryPart = qIdx >= 0 ? rest.slice(qIdx + 1) : '';
        const parts = pathPart.split(':');
        const pluginId = parts[0];
        const command = parts[1] || '';
        const query: Record<string, string> = {};
        if (command) query.command = command;
        if (queryPart) {
          for (const kv of queryPart.split('&')) {
            const [k, v] = kv.split('=');
            if (k) query[k] = decodeURIComponent(v || '');
          }
        }
        router.push({ path: `/plugin/${pluginId}`, query });
      }
    });
  } catch {
    // 非 Tauri 环境忽略
  }

  // 独立插件窗口（非 launcher）：确保获得焦点
  try {
    const win = getCurrentWebviewWindow();
    if (win.label !== 'launcher') {
      await win.setFocus();
    }
  } catch {
    // 非 Tauri 环境忽略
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
  <div class="app-wrapper" :class="{ 'is-pin': isPin }">
    <div class="app-container" :class="{ 'is-pin': isPin }">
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

.app-container.is-pin {
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  border: none;
  border-radius: 0;
}
</style>
