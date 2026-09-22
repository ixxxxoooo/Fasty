// @author ixxxxoooo
// 剪贴板历史 — 数据管理（读取、过滤、搜索、选中状态）

import type { ClipboardCategory, ClipboardEntry } from '@/types';
import { FileText, Image, ListFilter, Star } from 'lucide-vue-next';
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { getNextCategory, getPrevCategory } from '../clipboardHistoryUtils';

export function useClipboardHistoryData() {
  const { t } = useI18n();

  const entries = shallowRef<ClipboardEntry[]>([]);
  const searchQuery = ref('');
  const selectedIndex = ref(0);
  const isLoading = ref(false);
  const activeCategory = ref<ClipboardCategory>('all');
  const itemRefs = ref<(HTMLElement | null)[]>([]);

  let searchTimer: ReturnType<typeof setTimeout> | null = null;

  let requestSeq = 0;
  let disposed = false;
  onUnmounted(() => {
    disposed = true;
    requestSeq++;
    cleanupSearchTimer();
  });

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
    if (disposed)
      return;
    const seq = ++requestSeq;
    const query = searchQuery.value.trim();
    const category = activeCategory.value;
    isLoading.value = true;
    const prevSelected = entries.value[selectedIndex.value] ?? null;
    try {
      let loaded: ClipboardEntry[];
      if (query)
        loaded = (await fasty.clipboard.search(query)) as ClipboardEntry[];
      else if (category === 'favorites')
        loaded = (await fasty.clipboard.getFavorites()) as ClipboardEntry[];
      else
        loaded = (await fasty.clipboard.getHistory(100, category === 'all' ? undefined : category)) as ClipboardEntry[];
      if (disposed || seq !== requestSeq || category !== activeCategory.value || query !== searchQuery.value.trim())
        return;
      entries.value = loaded;
      restoreSelection(prevSelected?.id);
      logger.debug('clipboard', `加载 ${entries.value.length} 条记录`);
    }
    catch (e) {
      logger.error('clipboard', '加载剪贴板历史失败', e);
    }
    finally {
      if (seq === requestSeq)
        isLoading.value = false;
    }
  }

  /** 切换分类 */
  function switchCategory(category: ClipboardCategory) {
    requestSeq++;
    activeCategory.value = category;
    searchQuery.value = '';
    selectedIndex.value = 0;
    void fasty.setSubInputValue('');
    void loadEntries();
  }

  /** 切换到下一个分类（向右） */
  function switchCategoryNext() {
    switchCategory(getNextCategory(activeCategory.value));
  }

  /** 切换到上一个分类（向左） */
  function switchCategoryPrev() {
    switchCategory(getPrevCategory(activeCategory.value));
  }

  /** 搜索防抖 */
  function handleSearchInput() {
    requestSeq++;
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
    el?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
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
    switchCategoryNext,
    switchCategoryPrev,
    handleSearchInput,
    cleanupSearchTimer,
  };
}

/** useClipboardHistoryData 返回值类型，供 actions 等 composable 引用 */
export type ClipboardHistoryData = ReturnType<typeof useClipboardHistoryData>;
