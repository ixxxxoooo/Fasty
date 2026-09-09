// @author ixxxxoooo
// 剪贴板历史 — 数据管理（读取、过滤、搜索、选中状态）

import type { ClipboardCategory, ClipboardEntry } from '@/types';
import { FileText, Image, ListFilter, Star } from 'lucide-vue-next';
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { getClipboardFavorites, getClipboardHistory, searchClipboard } from '@/services/tauri';
import { logger } from '@/utils/logger';

export function useClipboardHistoryData() {
  const { t } = useI18n();

  const entries = ref<ClipboardEntry[]>([]);
  const searchQuery = ref('');
  const selectedIndex = ref(0);
  const isLoading = ref(false);
  const activeCategory = ref<ClipboardCategory>('all');
  const itemRefs = ref<(HTMLElement | null)[]>([]);

  let searchTimer: ReturnType<typeof setTimeout> | null = null;

  /** 分类标签列表 */
  const categories = computed(() => [
    { key: 'all' as ClipboardCategory, label: t('clipboard.all'), icon: ListFilter },
    { key: 'text' as ClipboardCategory, label: t('clipboard.text'), icon: FileText },
    { key: 'image' as ClipboardCategory, label: t('clipboard.image'), icon: Image },
    { key: 'favorites' as ClipboardCategory, label: t('clipboard.favorites'), icon: Star },
  ]);

  /** 当前展示的条目列表 */
  const displayEntries = computed(() => entries.value);

  /** 选中的条目 */
  const selectedEntry = computed(() => displayEntries.value[selectedIndex.value] ?? null);

  /**
   * 恢复选中项：
   * - 有原选中 id：优先定位到该条目；找不到且索引未越界则保持索引；越界则回退到末尾
   * - 无原选中（首次加载）：回到第一行
   */
  function restoreSelection(prevId?: number) {
    if (prevId === undefined) {
      selectedIndex.value = 0;
      return;
    }
    const idx = entries.value.findIndex(e => e.id === prevId);
    if (idx >= 0) {
      selectedIndex.value = idx;
    }
    else if (selectedIndex.value >= entries.value.length) {
      selectedIndex.value = Math.max(0, entries.value.length - 1);
    }
  }

  /** 加载剪贴板数据 */
  async function loadEntries() {
    isLoading.value = true;
    const prevSelected = entries.value[selectedIndex.value] ?? null;
    try {
      if (searchQuery.value.trim()) {
        entries.value = await searchClipboard(searchQuery.value.trim());
      }
      else if (activeCategory.value === 'favorites') {
        entries.value = await getClipboardFavorites();
      }
      else {
        const typeFilter = activeCategory.value === 'all' ? undefined : activeCategory.value;
        entries.value = await getClipboardHistory(100, typeFilter);
      }
      restoreSelection(prevSelected?.id);
      logger.debug('clipboard', `加载 ${entries.value.length} 条记录`);
    }
    catch (e) {
      logger.error('clipboard', '加载剪贴板历史失败', e);
    }
    finally {
      isLoading.value = false;
    }
  }

  /** 切换分类 */
  function switchCategory(category: ClipboardCategory) {
    activeCategory.value = category;
    searchQuery.value = '';
    void fasty.setSubInputValue('');
    void loadEntries();
  }

  /** 搜索防抖 */
  function handleSearchInput() {
    if (searchTimer)
      clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void loadEntries(), 200);
  }

  /** 清理搜索定时器 */
  function cleanupSearchTimer() {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
  }

  /** 选中项变化时滚动到可见区域 */
  watch(selectedIndex, async () => {
    await nextTick();
    const el = itemRefs.value[selectedIndex.value];
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  return {
    entries,
    searchQuery,
    selectedIndex,
    isLoading,
    activeCategory,
    itemRefs,
    categories,
    displayEntries,
    selectedEntry,
    loadEntries,
    switchCategory,
    handleSearchInput,
    cleanupSearchTimer,
  };
}

/** useClipboardHistoryData 返回值类型，供 actions 等 composable 引用 */
export type ClipboardHistoryData = ReturnType<typeof useClipboardHistoryData>;
