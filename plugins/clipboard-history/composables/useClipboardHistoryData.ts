// @author ixxxxoooo
// 剪贴板历史 — 数据管理（读取、过滤、搜索、选中状态）
//
// 选中策略（参考 Maccy / Paste / Raycast 等剪贴板管理器）：
// - 选中以条目 id 为准，而不是下标：列表刷新、新内容进入时选中项不会被「挤走」或跳回第一项
// - 仅在「打开面板 / 切换分类 / 修改搜索词」时重置为第一项，并滚动到顶部
// - 后台刷新只合并差异，不改变用户正在浏览的顺序，滚动位置保持不变
// - 删除 / 取消收藏后选中原位置的下一项

import type { ClipboardCategory, ClipboardEntry } from '@/types';
import { FileText, Image, ListFilter, Star } from 'lucide-vue-next';
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { isSameEntryList, mergeBackgroundEntries, resolveSelectedId } from '../clipboardSelection';

/** 加载模式：reset 重置选中到第一项；background 后台静默合并，保持选中与滚动 */
export type LoadMode = 'reset' | 'background';

/** 列表一次最多加载的条数 */
const HISTORY_PAGE_SIZE = 100;
/** 搜索防抖间隔（ms） */
const SEARCH_DEBOUNCE_MS = 200;

export function useClipboardHistoryData() {
  const { t } = useI18n();

  const entries = shallowRef<ClipboardEntry[]>([]);
  const searchQuery = ref('');
  const selectedId = ref<number | null>(null);
  const isLoading = ref(false);
  const activeCategory = ref<ClipboardCategory>('all');
  /** 条目 DOM 引用（按 id 索引，列表重排后依然有效） */
  const itemRefs = new Map<number, HTMLElement>();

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

  /** 选中项下标（由 selectedId 推导；写入时转换为 id，键盘 / 点击沿用下标语义） */
  const selectedIndex = computed<number>({
    get: () => {
      const idx = entries.value.findIndex(e => e.id === selectedId.value);
      return idx >= 0 ? idx : 0;
    },
    set: (idx) => {
      selectedId.value = entries.value[idx]?.id ?? null;
    },
  });

  /** 选中的条目 */
  const selectedEntry = computed(() => entries.value.find(e => e.id === selectedId.value) ?? null);

  /** 登记 / 注销条目 DOM（ref 回调） */
  function setItemRef(id: number, el: HTMLElement | null): void {
    if (el)
      itemRefs.set(id, el);
    else itemRefs.delete(id);
  }

  /** 列表滚动容器（取任意条目的父节点） */
  function getScroller(): HTMLElement | null {
    const first = entries.value[0] ? itemRefs.get(entries.value[0].id) : undefined;
    return first?.parentElement ?? null;
  }

  async function scrollToTop(): Promise<void> {
    await nextTick();
    getScroller()?.scrollTo({ top: 0 });
  }

  /** 拉取最新数据（搜索 > 收藏 > 分类历史） */
  async function fetchLoaded(query: string, category: ClipboardCategory): Promise<ClipboardEntry[]> {
    if (query)
      return (await fasty.clipboard.search(query)) as ClipboardEntry[];
    if (category === 'favorites')
      return (await fasty.clipboard.getFavorites()) as ClipboardEntry[];
    return (await fasty.clipboard.getHistory(
      HISTORY_PAGE_SIZE,
      category === 'all' ? undefined : category,
    )) as ClipboardEntry[];
  }

  /** 后台合并：保持顺序稳定、选中不变；用户已滚动时补偿位置，避免内容被顶走 */
  async function applyBackground(loaded: ClipboardEntry[]): Promise<void> {
    const previousIndex = selectedIndex.value;
    const merged = mergeBackgroundEntries(entries.value, loaded, selectedId.value);
    if (isSameEntryList(entries.value, merged))
      return;

    const scroller = getScroller();
    const anchor = selectedId.value !== null ? itemRefs.get(selectedId.value) : undefined;
    const shouldKeepScroll = !!scroller && !!anchor && scroller.scrollTop > 0;
    const anchorTopBefore = anchor?.offsetTop ?? 0;

    selectedId.value = resolveSelectedId(merged, selectedId.value, previousIndex);
    entries.value = merged;

    if (shouldKeepScroll) {
      await nextTick();
      if (scroller && anchor?.isConnected)
        scroller.scrollTop += anchor.offsetTop - anchorTopBefore;
    }
  }

  /** 加载剪贴板数据 */
  async function loadEntries(mode: LoadMode = 'reset'): Promise<void> {
    if (disposed)
      return;
    const seq = ++requestSeq;
    const query = searchQuery.value.trim();
    const category = activeCategory.value;
    if (mode === 'reset')
      isLoading.value = true;
    try {
      const loaded = await fetchLoaded(query, category);
      if (disposed || seq !== requestSeq || category !== activeCategory.value || query !== searchQuery.value.trim())
        return;
      if (mode === 'reset') {
        entries.value = loaded;
        selectedId.value = loaded[0]?.id ?? null;
        void scrollToTop();
      }
      else {
        await applyBackground(loaded);
      }
      logger.debug('clipboard', `加载 ${entries.value.length} 条记录（${mode}）`);
    }
    catch (e) {
      logger.error('clipboard', '加载剪贴板历史失败', e);
    }
    finally {
      if (seq === requestSeq)
        isLoading.value = false;
    }
  }

  /** 从列表中本地移除条目（删除 / 取消收藏），选中项顺延到原位置的下一项 */
  function removeFromList(id: number): void {
    const removedIndex = entries.value.findIndex(e => e.id === id);
    if (removedIndex < 0)
      return;
    const wasSelected = selectedId.value === id;
    const next = entries.value.filter(e => e.id !== id);
    entries.value = next;
    if (wasSelected)
      selectedId.value = resolveSelectedId(next, null, removedIndex);
  }

  /** 切换分类 */
  function switchCategory(category: ClipboardCategory): void {
    requestSeq++;
    activeCategory.value = category;
    searchQuery.value = '';
    void fasty.setSubInputValue('');
    void loadEntries('reset');
  }

  /** 搜索防抖（搜索词变化后重置选中到第一条结果） */
  function handleSearchInput(): void {
    requestSeq++;
    if (searchTimer)
      clearTimeout(searchTimer);
    searchTimer = setTimeout(() => void loadEntries('reset'), SEARCH_DEBOUNCE_MS);
  }

  /** 清理搜索定时器 */
  function cleanupSearchTimer(): void {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
  }

  /** 选中项变化（键盘 / 点击 / 重置）时滚动到可见区域；后台刷新不改变 id，因此不会触发 */
  watch(selectedId, async (id) => {
    if (id === null)
      return;
    await nextTick();
    itemRefs.get(id)?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  });

  return {
    entries,
    searchQuery,
    selectedId,
    selectedIndex,
    isLoading,
    activeCategory,
    categories,
    displayEntries,
    selectedEntry,
    setItemRef,
    loadEntries,
    removeFromList,
    switchCategory,
    handleSearchInput,
    cleanupSearchTimer,
  };
}

/** useClipboardHistoryData 返回值类型，供 actions 等 composable 引用 */
export type ClipboardHistoryData = ReturnType<typeof useClipboardHistoryData>;
