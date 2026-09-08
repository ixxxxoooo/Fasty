<!-- @author ixxxxoooo -->
<!-- Fasty 根组件 — 窗口容器 + 全局主题 + 跨窗口导航 -->
<script setup lang="ts">
import type { UnlistenFn } from '@tauri-apps/api/event';
import type { LocaleKey } from '@/locales';
import type { ThemeMode } from '@/stores/settings';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppContextMenu from '@/components/common/AppContextMenu.vue';
import { setLocale } from '@/locales';
import { hideWindow } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useSettingsStore } from '@/stores/settings';
import { readBootUiCache, writeBootUiCache } from '@/utils/bootCache';
import { logger } from '@/utils/logger';
import { openPluginPage } from '@/utils/openPlugin';
import { routeCoverVisible } from '@/utils/routeCover';

const router = useRouter();
const route = useRoute();
const settingsStore = useSettingsStore();
const pluginsStore = usePluginsStore();
const isPin = computed(() => route.path === '/pin');
/** 是否为截图编辑器独立窗 */
const isScreenshotEditor = computed(() => route.path === '/screenshot-editor');
/** 是否为插件分离窗 */
const isDetachWindow = ref(false);
let unlistenNavigate: UnlistenFn | null = null;
let unlistenTogglePlugin: UnlistenFn | null = null;
let unlistenSuperPanelNav: UnlistenFn | null = null;
let unlistenPluginIndexReady: UnlistenFn | null = null;

/**
 * 通知后端可立即 show 主窗口
 * 快捷键直达插件时，同路由不会 remount PluginView，必须在此处放行，否则会干等超时
 */
async function notifyUiReadyForShow() {
  try {
    await invoke('notify_launcher_ui_ready');
  }
  catch {
    // 非 Tauri 忽略
  }
}

/**
 * 是否使用裸壳（无 app-container 圆角边框）
 * pin / chrome=compact|none 的分离窗需要，避免双层 chrome
 */
/** 已知无外壳插件（manifest 未加载时的兜底） */
const BARE_FALLBACK_IDS = new Set(['desktop-pet', 'sticky-notes']);

const isSuperPanel = computed(() => route.path === '/super-panel');

const isBareShell = computed(() => {
  // 截图编辑器有自己的 chrome，避免外层毛玻璃双层导致白屏观感
  if (isPin.value || isSuperPanel.value || isScreenshotEditor.value)
    return true;
  if (!isDetachWindow.value)
    return false;
  const id = String(route.params.pluginId ?? '');
  if (!id)
    return false;
  if (BARE_FALLBACK_IDS.has(id))
    return true;
  const chrome = pluginsStore.plugins.find(p => p.id === id)?.pluginSetting?.detach?.chrome;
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

  // Vue 已接管渲染，移除 index.html 同步脚本设置的内联背景色
  // 让 main.css 的 var(--color-bg-primary) 全权接管，确保运行时切换主题生效
  document.documentElement.style.removeProperty('background');

  // 先用本地缓存同步上色/语言，避免 await IPC 期间白屏或错主题
  const boot = readBootUiCache();
  if (boot.theme)
    applyTheme(boot.theme);
  if (typeof boot.compactMode === 'boolean')
    applyCompact(boot.compactMode);
  if (boot.language)
    setLocale(boot.language as LocaleKey);

  // 后台拉取真实设置，完成后覆盖缓存并刷新 UI
  if (!settingsStore.isLoaded) {
    void settingsStore.loadSettings().then(() => {
      applyTheme(settingsStore.theme);
      applyCompact(settingsStore.compactMode);
      setLocale(settingsStore.language as LocaleKey);
      writeBootUiCache({
        theme: settingsStore.theme,
        language: settingsStore.language,
        compactMode: settingsStore.compactMode,
      });
      logger.debug('app', `设置已加载: theme=${settingsStore.theme}, language=${settingsStore.language}`);
    });
  }
  else {
    applyTheme(settingsStore.theme);
    applyCompact(settingsStore.compactMode);
    setLocale(settingsStore.language as LocaleKey);
    writeBootUiCache({
      theme: settingsStore.theme,
      language: settingsStore.language,
      compactMode: settingsStore.compactMode,
    });
  }

  if (!pluginsStore.isLoaded) {
    void pluginsStore.loadPlugins();
  }

  // 全局监听插件索引就绪：异步启动完成后刷新插件列表（Launcher 也会单独刷新默认项）
  try {
    unlistenPluginIndexReady = await listen('plugin-index-ready', () => {
      void pluginsStore.loadPlugins(true);
    });
  }
  catch {
    // 非 Tauri 忽略
  }

  let isLauncherWindow = true;
  try {
    const win = getCurrentWebviewWindow();
    isLauncherWindow = win.label === 'launcher';
    isDetachWindow.value = !isLauncherWindow && win.label.startsWith('plugin-');

    // 超级面板独立窗口强制永远锁定在 /super-panel
    if (win.label === 'super-panel' && route.path !== '/super-panel') {
      void router.replace('/super-panel');
    }
  }
  catch {
    isDetachWindow.value = false;
  }

  // 通用导航与插件唤醒监听只在主启动器窗口（launcher）生效，彻底防止超级面板或独立窗口被篡改路由
  if (isLauncherWindow) {
    try {
      unlistenNavigate = await listen<string>('navigate', async (event) => {
        const payload = event.payload;
        if (payload === 'settings') {
          await router.push('/settings');
        }
        else if (payload.startsWith('plugin:')) {
          // 支持格式: plugin:id / plugin:id:command / plugin:id:command?key=val
          const rest = payload.slice('plugin:'.length);
          const qIdx = rest.indexOf('?');
          const pathPart = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
          const queryPart = qIdx >= 0 ? rest.slice(qIdx + 1) : '';
          const parts = pathPart.split(':');
          const pluginId = parts[0];
          const command = parts[1] || '';
          const query: Record<string, string> = {};
          if (command)
            query.command = command;
          if (queryPart) {
            for (const kv of queryPart.split('&')) {
              const [k, v] = kv.split('=');
              if (k)
                query[k] = decodeURIComponent(v || '');
            }
          }
          await openPluginPage(router, pluginId, query);
        }
        // 同页再唤醒时组件不 remount，必须在此通知，否则后端会干等超时导致剪贴板等快捷键迟钝
        await notifyUiReadyForShow();
      });
    }
    catch {
      // 非 Tauri 环境忽略
    }

    // 插件快捷键再按一次：若已在该插件页则关闭并回首页
    try {
      unlistenTogglePlugin = await listen<string>('toggle-plugin', async (event) => {
        const payload = event.payload;
        if (!payload.startsWith('plugin:'))
          return;
        const rest = payload.slice('plugin:'.length);
        const qIdx = rest.indexOf('?');
        const pathPart = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
        const queryPart = qIdx >= 0 ? rest.slice(qIdx + 1) : '';
        const parts = pathPart.split(':');
        const pluginId = parts[0];
        const command = parts[1] || '';
        const query: Record<string, string> = {};
        if (command)
          query.command = command;
        if (queryPart) {
          for (const kv of queryPart.split('&')) {
            const [k, v] = kv.split('=');
            if (k)
              query[k] = decodeURIComponent(v || '');
          }
        }

        const onSamePlugin = route.path === `/plugin/${pluginId}`;
        if (onSamePlugin) {
          try {
            await hideWindow();
          }
          catch {
            // 忽略
          }
          router.push('/');
          return;
        }
        await openPluginPage(router, pluginId, query);
      });
    }
    catch {
      // 忽略
    }

    // 监听超级面板导航事件（仅由主窗口接收并跳转，展现对应插件）
    try {
      unlistenSuperPanelNav = await listen<{
        pluginId: string
        query?: Record<string, string>
      }>('super-panel-navigate', async (event) => {
        const { pluginId, query } = event.payload;
        logger.info('app', `主窗口响应超级面板导航: ${pluginId}`);
        if (pluginId === 'settings') {
          await router.push({ path: '/settings', query });
        }
        else {
          await openPluginPage(router, pluginId, (query ?? {}) as Record<string, string>);
        }
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          await invoke('show_main_window');
        }
        catch {
          // 忽略
        }
      });
    }
    catch {
      // 非 Tauri 环境忽略
    }
  }

  // 独立插件窗口（非 launcher）：确保获得焦点
  try {
    const win = getCurrentWebviewWindow();
    if (win.label !== 'launcher') {
      await win.setFocus();
    }
  }
  catch {
    // 非 Tauri 环境忽略
  }
});

watch(
  () => settingsStore.theme,
  (theme) => {
    applyTheme(theme);
    writeBootUiCache({ theme });
  },
);
watch(
  () => settingsStore.compactMode,
  (compact) => {
    applyCompact(compact);
    writeBootUiCache({ compactMode: compact });
  },
);
watch(
  () => settingsStore.language,
  (lang) => {
    setLocale(lang as LocaleKey);
    writeBootUiCache({ language: lang });
  },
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
  unlistenSuperPanelNav?.();
  unlistenPluginIndexReady?.();
});
</script>

<template>
  <div class="app-wrapper" :class="{ 'is-pin': isPin, 'is-bare': isBareShell }">
    <div class="app-container" :class="{ 'is-pin': isPin, 'is-bare': isBareShell }">
      <!-- KeepAlive 缓存 Launcher，返回首页时不重挂载，减少进出插件闪白 -->
      <router-view v-slot="{ Component, route: r }">
        <KeepAlive :include="['LauncherView']">
          <component :is="Component" :key="r.path.startsWith('/plugin/') ? `plugin:${r.params.pluginId}` : r.path" />
        </KeepAlive>
      </router-view>
      <!-- 与窗口同色的遮罩：盖住进入/退出插件时的中间空帧 -->
      <div v-show="routeCoverVisible" class="route-cover" aria-hidden="true" />
    </div>
    <!-- macOS 原生风格全局上下文菜单 -->
    <AppContextMenu />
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
  /* 完全不透明实色打底 — 不再使用 color-mix/backdrop-filter
   * 之前 97% 不透明 + backdrop-filter:blur 会让 HudWindow 毛玻璃渗透出蓝色渐变
   * 且在窗口 show 的首帧（WebView 尚未合成）暴露系统毛玻璃导致闪白/闪蓝 */
  background: var(--color-bg-primary);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border: 0.5px solid var(--color-border-light);
  border-radius: var(--radius-xl);
  position: relative;
}

.app-container.is-pin,
.app-container.is-bare {
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  border: none;
  border-radius: 0;
}

/* 路由切换遮罩：实色铺满，与容器同色，视觉上连续无闪 */
.route-cover {
  position: absolute;
  inset: 0;
  z-index: 50;
  background: var(--color-bg-primary);
  border-radius: inherit;
  pointer-events: none;
}
</style>
