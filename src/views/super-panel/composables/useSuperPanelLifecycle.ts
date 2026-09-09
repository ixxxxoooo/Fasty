// @author ixxxxoooo
// 超级面板生命周期 composable — 挂载/卸载、Tauri 事件监听与面板数据加载

import type { ComputedRef, Ref } from 'vue';
import type { RecentUsageItem } from '@/components/super-panel/SuperPanelDockView.vue';
import type { InlineActionResult } from '@/composables/super-panel/useSuperPanelActions';
import type { SmartPreview } from '@/services/tauri';
import type { ActiveWindowInfo, ContentMatchResult } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { onMounted, onUnmounted } from 'vue';
import { logger } from '@/utils/logger';

export interface UseSuperPanelLifecycleOptions {
  selectedText: Ref<string>
  windowInfo: Ref<ActiveWindowInfo | null>
  pluginMatches: Ref<ContentMatchResult[]>
  previews: Ref<SmartPreview[]>
  selectedIndex: Ref<number>
  hasData: Ref<boolean>
  toastMessage: Ref<string>
  inlineAction: Ref<InlineActionResult | null>
  activeTab: Ref<'context' | 'dock'>
  hasContext: ComputedRef<boolean>
  panelOpacity: Ref<number>
  panelBlur: Ref<number>
  showRecents: Ref<boolean>
  showClipboard: Ref<boolean>
  configuredToolIds: Ref<string[]>
  recentPlugins: Ref<RecentUsageItem[]>
  loadLatestClipboard: () => Promise<void>
  adjustWindowHeight: () => void | Promise<void>
  initResizeObserver: () => void
  setPopupDirection: (y: 'down' | 'up', initialHeight?: number) => void
  handleKeydown: (e: KeyboardEvent) => void
  loadPlugins: () => void
}

export function useSuperPanelLifecycle(options: UseSuperPanelLifecycleOptions) {
  const {
    selectedText,
    windowInfo,
    pluginMatches,
    previews,
    selectedIndex,
    hasData,
    toastMessage,
    inlineAction,
    activeTab,
    hasContext,
    panelOpacity,
    panelBlur,
    showRecents,
    showClipboard,
    configuredToolIds,
    recentPlugins,
    loadLatestClipboard,
    adjustWindowHeight,
    initResizeObserver,
    setPopupDirection,
    handleKeydown,
    loadPlugins,
  } = options;

  const unlisteners: (() => void)[] = [];

  async function loadPanelAppearanceSettings() {
    try {
      const opacityStr = await invoke<string | null>('get_setting', { key: 'super_panel_opacity' });
      if (opacityStr) {
        const val = parseInt(opacityStr, 10);
        if (Number.isFinite(val) && val >= 30 && val <= 100)
          panelOpacity.value = val;
      }
    }
    catch (e) {
      logger.warn('super-panel', '加载面板不透明度设置失败', e);
    }
    try {
      const blurStr = await invoke<string | null>('get_setting', { key: 'super_panel_blur' });
      if (blurStr) {
        const val = parseInt(blurStr, 10);
        if (Number.isFinite(val) && val >= 0 && val <= 60)
          panelBlur.value = val;
      }
    }
    catch (e) {
      logger.warn('super-panel', '加载面板模糊度设置失败', e);
    }
    try {
      const recentsStr = await invoke<string | null>('get_setting', { key: 'super_panel_show_recents' });
      if (recentsStr !== null && recentsStr !== undefined)
        showRecents.value = recentsStr !== 'false';
    }
    catch (e) {
      logger.warn('super-panel', '加载最近使用展示设置失败', e);
    }
    try {
      const clipStr = await invoke<string | null>('get_setting', { key: 'super_panel_show_clipboard' });
      if (clipStr !== null && clipStr !== undefined)
        showClipboard.value = clipStr !== 'false';
    }
    catch (e) {
      logger.warn('super-panel', '加载剪贴板预览设置失败', e);
    }
    try {
      const toolsStr = await invoke<string | null>('get_setting', { key: 'super_panel_quick_tools' });
      if (toolsStr) {
        const parsed = JSON.parse(toolsStr);
        if (Array.isArray(parsed) && parsed.length > 0) {
          configuredToolIds.value = parsed;
        }
      }
    }
    catch (e) {
      logger.warn('super-panel', '加载常用工具配置失败', e);
    }
  }

  async function loadRecentPlugins() {
    try {
      const recents = await invoke<RecentUsageItem[]>('get_recent_usage');
      if (recents && Array.isArray(recents)) {
        recentPlugins.value = recents.slice(0, 4).map(item => ({
          id: item.id,
          title: item.title || item.id,
          subtitle: item.subtitle,
          icon: item.icon,
          item_type: item.item_type,
          plugin_id: item.plugin_id,
        }));
      }
      else {
        recentPlugins.value = [];
      }
    }
    catch (e: unknown) {
      logger.debug('super-panel', '加载最近使用插件失败', e);
      recentPlugins.value = [];
    }
  }

  async function loadDesktopHubData() {
    await loadPanelAppearanceSettings();
    await loadRecentPlugins();
    await loadLatestClipboard();
    void adjustWindowHeight();
  }

  onMounted(async () => {
    void loadPlugins();
    const unShowV2 = await listen<{
      selectedText: string
      windowInfo: ActiveWindowInfo | null
      matches: ContentMatchResult[]
      previews: SmartPreview[]
      direction?: { x: string, y: 'down' | 'up' }
      initialHeight?: number
    }>('super-panel-show-v2', async (event) => {
      const data = event.payload;
      if (data.direction?.y) {
        setPopupDirection(data.direction.y, data.initialHeight);
      }
      selectedText.value = data.selectedText || '';
      windowInfo.value = data.windowInfo || null;
      pluginMatches.value = data.matches || [];
      previews.value = data.previews || [];
      selectedIndex.value = 0;
      hasData.value = true;
      toastMessage.value = '';
      inlineAction.value = null;
      activeTab.value = hasContext.value ? 'context' : 'dock';

      await loadDesktopHubData();
      await adjustWindowHeight();
      initResizeObserver();
    });
    unlisteners.push(unShowV2);

    window.addEventListener('keydown', handleKeydown);
    await loadDesktopHubData();
    await adjustWindowHeight();
    initResizeObserver();
  });

  onUnmounted(() => {
    unlisteners.forEach(fn => fn());
    window.removeEventListener('keydown', handleKeydown);
  });
}
