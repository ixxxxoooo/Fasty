<!-- @author ixxxxoooo -->
<!-- Fasty 根组件 — 窗口容器 + 全局主题 + 跨窗口导航 -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useSettingsStore, type ThemeMode } from '@/stores/settings';
import { usePluginsStore } from '@/stores/plugins';
import { hideWindow } from '@/services/tauri';
import { logger } from '@/utils/logger';
import { setLocale, type LocaleKey } from '@/locales';

const router = useRouter();
const route = useRoute();
const settingsStore = useSettingsStore();
const pluginsStore = usePluginsStore();
const isPin = computed(() => route.path === '/pin');
/** 是否为插件分离窗 */
const isDetachWindow = ref(false);
let unlistenNavigate: UnlistenFn | null = null;
let unlistenTogglePlugin: UnlistenFn | null = null;

/**
 * 是否使用裸壳（无 app-container 圆角边框）
 * pin / chrome=compact|none 的分离窗需要，避免双层 chrome
 */
/** 已知无外壳插件（manifest 未加载时的兜底） */
const BARE_FALLBACK_IDS = new Set(['desktop-pet']);

const isBareShell = computed(() => {
  if (isPin.value) return true;
  if (!isDetachWindow.value) return false;
  const id = String(route.params.pluginId ?? '');
  if (!id) return false;
  if (BARE_FALLBACK_IDS.has(id)) return true;
  const chrome = pluginsStore.plugins.find((p) => p.id === id)?.pluginSetting?.detach?.chrome;
  return chrome === 'compact' || chrome === 'none';
});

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
  logger.debug('app', `设置已加载: theme=${settingsStore.theme}, language=${settingsStore.language}`);
  applyTheme(settingsStore.theme);
  applyCompact(settingsStore.compactMode);
  // 初始化语言
  setLocale(settingsStore.language as LocaleKey);

  if (!pluginsStore.isLoaded) {
    void pluginsStore.loadPlugins();
  }

  try {
    const win = getCurrentWebviewWindow();
    isDetachWindow.value = win.label !== 'launcher' && win.label.startsWith('plugin-');
  } catch {
    isDetachWindow.value = false;
  }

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

  // 插件快捷键再按一次：若已在该插件页则关闭并回首页
  try {
    unlistenTogglePlugin = await listen<string>('toggle-plugin', async (event) => {
      const payload = event.payload;
      if (!payload.startsWith('plugin:')) return;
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

      const onSamePlugin = route.path === `/plugin/${pluginId}`;
      if (onSamePlugin) {
        try {
          await hideWindow();
        } catch {
          // 忽略
        }
        router.push('/');
        return;
      }
      router.push({ path: `/plugin/${pluginId}`, query });
    });
  } catch {
    // 忽略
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
watch(
  () => settingsStore.language,
  (lang) => setLocale(lang as LocaleKey),
);
/** 裸壳窗去掉 html 圆角裁剪，避免宠物等异形仍被切成圆角方块 */
watch(
  isBareShell,
  (bare) => {
    document.documentElement.classList.toggle('is-bare-shell', bare);
  },
  { immediate: true },
);

onUnmounted(() => {
  unlistenNavigate?.();
  unlistenTogglePlugin?.();
});
</script>

<template>
  <div class="app-wrapper" :class="{ 'is-pin': isPin, 'is-bare': isBareShell }">
    <div class="app-container" :class="{ 'is-pin': isPin, 'is-bare': isBareShell }">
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

.app-container.is-pin,
.app-container.is-bare {
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  border: none;
  border-radius: 0;
}
</style>
