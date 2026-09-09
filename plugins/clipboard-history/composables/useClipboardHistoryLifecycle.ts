// @author ixxxxoooo
// 剪贴板历史 — 生命周期（Tauri 事件监听、子输入框、定时刷新）

import type { ComputedRef, Ref } from 'vue';
import type { ClipboardCategory } from '@/types';
import { onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

interface UseClipboardHistoryLifecycleOptions {
  pluginData: Record<string, string>
  initialCommand?: ComputedRef<string>
  searchQuery: Ref<string>
  activeCategory: Ref<ClipboardCategory>
  loadEntries: () => Promise<void>
  handleSearchInput: () => void
  cleanupSearchTimer: () => void
  cleanupActionTimers: () => void
}

export function useClipboardHistoryLifecycle(options: UseClipboardHistoryLifecycleOptions) {
  const {
    pluginData,
    initialCommand,
    searchQuery,
    activeCategory,
    loadEntries,
    handleSearchInput,
    cleanupSearchTimer,
    cleanupActionTimers,
  } = options;

  const { t } = useI18n();

  let subInputUnlisten: (() => void) | null = null;
  let refreshTimer: ReturnType<typeof setInterval> | null = null;
  let clipboardChangeUnlisten: (() => void) | null = null;
  let windowShownUnlisten: (() => void) | null = null;

  onMounted(async () => {
    if (pluginData && 'content' in pluginData) {
      delete pluginData.content;
    }
    searchQuery.value = '';

    subInputUnlisten = await fasty.setSubInput(
      ({ text }) => {
        searchQuery.value = text;
        handleSearchInput();
      },
      t('clipboard.searchPlaceholder'),
      true,
    );

    void fasty.setSubInputValue('');

    if (initialCommand?.value === 'favorites') {
      activeCategory.value = 'favorites';
      searchQuery.value = '';
      void fasty.setSubInputValue('');
    }

    await loadEntries();

    clipboardChangeUnlisten = await fasty.clipboard.onClipboardChange(() => {
      if (!searchQuery.value.trim())
        void loadEntries();
    });

    refreshTimer = setInterval(() => {
      if (!searchQuery.value.trim())
        void loadEntries();
    }, 3000);

    try {
      const { listen } = await import('@tauri-apps/api/event');
      windowShownUnlisten = await listen('fasty:window-shown', () => {
        if (searchQuery.value) {
          searchQuery.value = '';
          void fasty.setSubInputValue('');
        }
        void loadEntries();
      });
    }
    catch (e: unknown) {
      logger.debug('clipboard', '监听剪贴板事件失败（非 Tauri 环境可忽略）', e);
    }
  });

  onUnmounted(() => {
    if (subInputUnlisten)
      subInputUnlisten();
    if (clipboardChangeUnlisten)
      clipboardChangeUnlisten();
    if (windowShownUnlisten)
      windowShownUnlisten();
    void fasty.removeSubInput();
    cleanupSearchTimer();
    cleanupActionTimers();
    if (refreshTimer)
      clearInterval(refreshTimer);
  });
}
