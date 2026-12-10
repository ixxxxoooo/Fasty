// @author ixxxxoooo
// 剪贴板历史 — 生命周期（Tauri 事件监听、子输入框、定时刷新）

import type { ComputedRef, Ref } from 'vue';
import type { LoadMode } from './useClipboardHistoryData';
import type { ClipboardCategory } from '@/types';
import { onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { createResourceScope } from '@/utils/resourceScope';

interface UseClipboardHistoryLifecycleOptions {
  pluginData: Record<string, string>
  initialCommand?: ComputedRef<string>
  searchQuery: Ref<string>
  activeCategory: Ref<ClipboardCategory>
  loadEntries: (mode?: LoadMode) => Promise<void>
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

  const scope = createResourceScope();
  let refreshTimer: ReturnType<typeof setInterval> | null = null;

  onMounted(async () => {
    try {
      if (pluginData && 'content' in pluginData) {
        delete pluginData.content;
      }
      searchQuery.value = '';

      scope.add(
        await fasty.setSubInput(
          ({ text }) => {
            searchQuery.value = text;
            handleSearchInput();
          },
          t('clipboard.searchPlaceholder'),
          true,
        ),
      );
      if (scope.disposed)
        return;

      void fasty.setSubInputValue('');

      if (initialCommand?.value === 'favorites') {
        activeCategory.value = 'favorites';
        searchQuery.value = '';
        void fasty.setSubInputValue('');
      }

      await loadEntries();
      if (scope.disposed)
        return;

      scope.add(
        await fasty.clipboard.onClipboardChange(() => {
          if (!searchQuery.value.trim())
            void loadEntries('background');
        }),
      );
      if (scope.disposed)
        return;

      refreshTimer = setInterval(() => {
        if (document.visibilityState !== 'hidden' && !searchQuery.value.trim())
          void loadEntries('background');
      }, 3000);

      try {
        scope.add(
          await fasty.onWindowShown(() => {
            if (searchQuery.value) {
              searchQuery.value = '';
              void fasty.setSubInputValue('');
            }
            // 重新唤出面板：回到最新内容并选中第一项（与业界剪贴板工具一致）
            void loadEntries('reset');
          }),
        );
      }
      catch (e: unknown) {
        logger.debug('clipboard', '监听窗口显示事件失败（非 Tauri 环境可忽略）', e);
      }
    }
    catch (error: unknown) {
      logger.error('clipboard', '剪贴板初始化失败', error);
    }
  });

  onUnmounted(() => {
    scope.dispose();
    void fasty.removeSubInput();
    cleanupSearchTimer();
    cleanupActionTimers();
    if (refreshTimer)
      clearInterval(refreshTimer);
  });
}
