// @author ixxxxoooo
// Fasty 根组件启动逻辑 — 主题/语言初始化、窗口类型检测、全局事件监听

import type { UnlistenFn } from '@tauri-apps/api/event';
import type { LocaleKey } from '@/locales';
import type { ThemeMode } from '@/stores/settings';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { setLocale } from '@/locales';
import { hideWindow } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useSettingsStore } from '@/stores/settings';
import { applyDesign, applyIconStyle, applyMotion } from '@/utils/appearance';
import { readBootUiCache, writeBootUiCache } from '@/utils/bootCache';
import { logger } from '@/utils/logger';
import { openPluginPage } from '@/utils/openPlugin';
import { useHostReminders } from './useHostReminders';

/** 已知无外壳插件（manifest 未加载时的兜底） */
const BARE_FALLBACK_IDS = new Set(['desktop-pet', 'sticky-notes']);

/**
 * 应用主题到根元素
 */
function applyTheme(theme: ThemeMode) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
}

/**
 * 应用紧凑模式到根元素
 */
function applyCompact(compact: boolean) {
  document.documentElement.classList.toggle('compact', compact);
}

/**
 * 通知后端可立即 show 主窗口
 */
async function notifyUiReadyForShow() {
  try {
    await invoke('notify_launcher_ui_ready');
  }
  catch (e: unknown) {
    logger.debug('app', '通知 UI 就绪失败（非 Tauri 环境可忽略）', e);
  }
}

/** 解析 navigate/toggle-plugin 事件 payload 为插件 ID 与 query */
function parsePluginPayload(payload: string): { pluginId: string, query: Record<string, string> } | null {
  if (!payload.startsWith('plugin:'))
    return null;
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
  return { pluginId, query };
}

export function useAppBootstrap() {
  const router = useRouter();
  const route = useRoute();
  const settingsStore = useSettingsStore();
  const pluginsStore = usePluginsStore();

  // 宿主级提醒兜底（插件关闭时仍写回 Todo 状态）
  useHostReminders();

  const isPin = computed(() => route.path === '/pin');
  const isScreenshotEditor = computed(() => route.path === '/screenshot-editor');
  const isDetachWindow = ref(false);
  const isSuperPanel = computed(() => route.path === '/super-panel');
  const isTrayPanel = computed(() => route.path === '/tray-panel');

  const isBareShell = computed(() => {
    if (isPin.value || isSuperPanel.value || isTrayPanel.value || isScreenshotEditor.value)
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

  let unlistenNavigate: UnlistenFn | null = null;
  let unlistenTogglePlugin: UnlistenFn | null = null;
  let unlistenSuperPanelNav: UnlistenFn | null = null;
  let unlistenPluginIndexReady: UnlistenFn | null = null;

  /** 注册 launcher 窗口专属事件监听 */
  async function setupLauncherListeners() {
    try {
      unlistenNavigate = await listen<string>('navigate', async (event) => {
        const payload = event.payload;
        if (payload === 'settings') {
          await router.push('/settings');
        }
        else if (payload.startsWith('settings:')) {
          // 形如 settings:about —— 直达指定设置分区
          await router.push({ path: '/settings', query: { tab: payload.slice('settings:'.length) } });
        }
        else if (payload.startsWith('plugin:')) {
          const parsed = parsePluginPayload(payload);
          if (parsed)
            await openPluginPage(router, parsed.pluginId, parsed.query);
        }
        await notifyUiReadyForShow();
      });
    }
    catch (e: unknown) {
      logger.debug('app', '注册 navigate 监听失败（非 Tauri 环境可忽略）', e);
    }

    try {
      unlistenTogglePlugin = await listen<string>('toggle-plugin', async (event) => {
        const parsed = parsePluginPayload(event.payload);
        if (!parsed)
          return;
        const { pluginId, query } = parsed;
        const onSamePlugin = route.path === `/plugin/${pluginId}`;
        if (onSamePlugin) {
          try {
            await hideWindow();
          }
          catch (e: unknown) {
            logger.debug('app', '隐藏窗口失败（toggle-plugin 回首页）', e);
          }
          router.push('/');
          return;
        }
        await openPluginPage(router, pluginId, query);
      });
    }
    catch (e: unknown) {
      logger.debug('app', '注册 toggle-plugin 监听失败', e);
    }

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
          await invoke('show_main_window');
        }
        catch (e: unknown) {
          logger.debug('app', '显示主窗口失败（super-panel-navigate）', e);
        }
      });
    }
    catch (e: unknown) {
      logger.debug('app', '注册 super-panel-navigate 监听失败（非 Tauri 环境可忽略）', e);
    }
  }

  onMounted(async () => {
    logger.info('app', 'Fasty 初始化');

    document.documentElement.style.removeProperty('background');

    const boot = readBootUiCache();
    if (boot.theme)
      applyTheme(boot.theme);
    if (typeof boot.compactMode === 'boolean')
      applyCompact(boot.compactMode);
    if (boot.language)
      setLocale(boot.language as LocaleKey);

    if (!settingsStore.isLoaded) {
      void settingsStore.loadSettings().then(() => {
        applyTheme(settingsStore.theme);
        applyCompact(settingsStore.compactMode);
        applyDesign(settingsStore.design);
        applyIconStyle(settingsStore.iconStyle);
        applyMotion(settingsStore.motion);
        setLocale(settingsStore.language as LocaleKey);
        writeBootUiCache({
          theme: settingsStore.theme,
          language: settingsStore.language,
          compactMode: settingsStore.compactMode,
          design: settingsStore.design,
          iconStyle: settingsStore.iconStyle,
          motion: settingsStore.motion,
        });
        logger.debug('app', `设置已加载: theme=${settingsStore.theme}, language=${settingsStore.language}`);
      });
    }
    else {
      applyTheme(settingsStore.theme);
      applyCompact(settingsStore.compactMode);
      applyDesign(settingsStore.design);
      applyIconStyle(settingsStore.iconStyle);
      applyMotion(settingsStore.motion);
      setLocale(settingsStore.language as LocaleKey);
      writeBootUiCache({
        theme: settingsStore.theme,
        language: settingsStore.language,
        compactMode: settingsStore.compactMode,
        design: settingsStore.design,
        iconStyle: settingsStore.iconStyle,
        motion: settingsStore.motion,
      });
    }

    if (!pluginsStore.isLoaded) {
      void pluginsStore.loadPlugins();
    }

    try {
      unlistenPluginIndexReady = await listen('plugin-index-ready', () => {
        void pluginsStore.loadPlugins(true);
      });
    }
    catch (e: unknown) {
      logger.debug('app', '注册 plugin-index-ready 监听失败（非 Tauri 环境可忽略）', e);
    }

    let isLauncherWindow = true;
    try {
      const win = getCurrentWebviewWindow();
      isLauncherWindow = win.label === 'launcher';
      isDetachWindow.value = !isLauncherWindow && win.label.startsWith('plugin-');

      if (win.label === 'super-panel' && route.path !== '/super-panel') {
        void router.replace('/super-panel');
      }
    }
    catch (e: unknown) {
      logger.debug('app', '检测窗口类型失败', e);
      isDetachWindow.value = false;
    }

    if (isLauncherWindow) {
      await setupLauncherListeners();
    }

    try {
      const win = getCurrentWebviewWindow();
      if (win.label !== 'launcher' && !isPin.value && !isScreenshotEditor.value) {
        await win.setFocus();
      }
    }
    catch (e: unknown) {
      logger.debug('app', '设置窗口焦点失败（非 Tauri 环境可忽略）', e);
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
    () => settingsStore.design,
    (design) => {
      applyDesign(design);
      writeBootUiCache({ design });
    },
  );
  watch(
    () => settingsStore.iconStyle,
    (style) => {
      applyIconStyle(style);
      writeBootUiCache({ iconStyle: style });
    },
  );
  watch(
    () => settingsStore.motion,
    (mode) => {
      applyMotion(mode);
      writeBootUiCache({ motion: mode });
    },
  );
  watch(
    () => settingsStore.language,
    (lang) => {
      setLocale(lang as LocaleKey);
      writeBootUiCache({ language: lang });
    },
  );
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

  return {
    isPin,
    isBareShell,
  };
}
