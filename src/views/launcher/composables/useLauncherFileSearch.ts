// @author ixxxxoooo
// Launcher 文件搜索 — 防抖查询与结果管理

import type { FileResult } from '@/types';
import { computed, shallowRef, watch } from 'vue';
import { searchFiles } from '@/services/tauri';
import { useSearchStore } from '@/stores/search';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';

/** 文件搜索防抖间隔（毫秒） */
const FILE_SEARCH_DEBOUNCE_MS = 450;
/** 文件搜索最少字符（减少宽泛查询导致的 Spotlight 卡顿） */
const FILE_SEARCH_MIN_CHARS = 3;

export function useLauncherFileSearch() {
  const searchStore = useSearchStore();
  const settingsStore = useSettingsStore();

  const fileResults = shallowRef<FileResult[]>([]);

  /** 文件搜索防抖定时器 */
  let fileSearchTimer: ReturnType<typeof setTimeout> | null = null;
  /** 文件搜索请求序号，防止旧结果覆盖新结果 */
  let fileSearchSeq = 0;

  /** 是否启用文件搜索 */
  const fileSearchEnabled = computed(() => settingsStore.fileSearchEnabled);

  /** 监听搜索词变化，并行查询文件（带序号防竞态） */
  watch(
    () => searchStore.query,
    (q) => {
      if (fileSearchTimer)
        clearTimeout(fileSearchTimer);
      const seq = ++fileSearchSeq;
      fileSearchTimer = setTimeout(async () => {
        const trimmed = q.trim();
        if (!fileSearchEnabled.value || trimmed.length < FILE_SEARCH_MIN_CHARS) {
          if (seq === fileSearchSeq)
            fileResults.value = [];
          return;
        }
        try {
          const res = await searchFiles(trimmed);
          // 仅最新请求写入；过期结果直接丢弃（后端也会 cancel mdfind）
          if (seq === fileSearchSeq) {
            fileResults.value = res;
            logger.debug('launcher', `文件搜索: ${res.length} 条结果`);
          }
        }
        catch (e) {
          if (seq === fileSearchSeq) {
            logger.error('launcher', '文件搜索失败', e);
            fileResults.value = [];
          }
        }
      }, FILE_SEARCH_DEBOUNCE_MS);
    },
  );

  /** 关闭文件搜索时立即清空旧结果 */
  watch(fileSearchEnabled, (enabled) => {
    if (!enabled)
      fileResults.value = [];
  });

  /** 重置文件搜索状态 */
  function resetFileSearch() {
    fileResults.value = [];
    if (fileSearchTimer) {
      clearTimeout(fileSearchTimer);
      fileSearchTimer = null;
    }
    fileSearchSeq++;
  }

  /** 卸载时清理定时器 */
  function cleanupFileSearch() {
    if (fileSearchTimer)
      clearTimeout(fileSearchTimer);
  }

  return {
    fileResults,
    fileSearchEnabled,
    resetFileSearch,
    cleanupFileSearch,
  };
}
