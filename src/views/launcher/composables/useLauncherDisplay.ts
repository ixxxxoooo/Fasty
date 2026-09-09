// @author ixxxxoooo
// Launcher 搜索结果展示 — 默认列表、分页与展示逻辑

import type { ComputedRef, Ref } from 'vue';
import type { PastedImageData } from '@/components/search/SearchInput.vue';
import type { SearchItem } from '@/types';
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { getDefaultPluginItems } from '@/services/tauri';
import { usePluginsStore } from '@/stores/plugins';
import { useRecentStore } from '@/stores/recent';
import { useSearchStore } from '@/stores/search';
import { readCachedDefaultItems, writeCachedDefaultItems } from '@/utils/bootCache';
import { logger } from '@/utils/logger';

/** 默认列表懒加载：初始条数 + 每次滚动加载条数 */
const DEFAULT_VISIBLE_COUNT = 20;
const LOAD_MORE_STEP = 20;

interface UseLauncherDisplayOptions {
  pastedImage: Ref<PastedImageData | null>
  imageActionItems: ComputedRef<SearchItem[]>
}

export function useLauncherDisplay(options: UseLauncherDisplayOptions) {
  const { pastedImage, imageActionItems } = options;
  const { t } = useI18n();
  const searchStore = useSearchStore();
  const pluginsStore = usePluginsStore();
  const recentStore = useRecentStore();

  const visibleCount = ref(DEFAULT_VISIBLE_COUNT);

  /** 后端已过滤的默认插件列表（内置 + 已启用） */
  const defaultPluginItems = ref<SearchItem[]>(readCachedDefaultItems() ?? []);

  /** 默认列表是否仍在首次加载（无缓存时展示骨架，避免空白感） */
  const isListLoading = ref(false);

  /** 是否有搜索词 */
  const hasQuery = computed(() => searchStore.query.trim().length > 0);

  /**
   * 展示列表：
   * - 粘贴图片中 → 图片专属操作推荐列表（支持搜索词过滤）
   * - 有搜索词 → 搜索结果 + 计算器推送
   * - 无搜索词 → 最近使用（倒序）置顶 + 内置插件全量（懒加载分页）
   */
  const displayResults = computed(() => {
    if (pastedImage.value) {
      return imageActionItems.value;
    }
    if (hasQuery.value) {
      const push = searchStore.pushResults;
      if (push.length === 0)
        return searchStore.results;
      // 高优先级推送（计算器、显式查词 ?word 等 score >= 500）置顶显示
      const highPush = push.filter(p => (p.score ?? 0) >= 500);
      // 隐式轻量推送（如普通英文单词隐式匹配 score < 500）排在常规搜索结果之后
      const lowPush = push.filter(p => (p.score ?? 0) < 500);
      return [...highPush, ...searchStore.results, ...lowPush];
    }
    const recent = recentStore.topRecent.map(item => ({
      ...item,
      subtitle: item.subtitle || t('common.recentUsage'),
    }));
    // 内置插件中去重最近使用已有的条目，避免重复显示
    const recentIds = new Set(recent.map(i => i.id));
    const builtins = defaultPluginItems.value.filter(i => !recentIds.has(i.id));
    return [...recent, ...builtins.slice(0, visibleCount.value)];
  });

  /** 当前选中项 */
  const selectedItem = computed(() => {
    return displayResults.value[searchStore.selectedIndex] ?? null;
  });

  /** 加载默认插件列表（先展示缓存，再后台刷新） */
  async function loadDefaultPluginItems() {
    try {
      // 无缓存且列表为空时进入加载态，让 UI 显示骨架而非空白
      if (defaultPluginItems.value.length === 0 && !hasQuery.value) {
        isListLoading.value = true;
      }
      const items = await getDefaultPluginItems();
      isListLoading.value = false;
      // 空结果不覆盖已有缓存/列表，避免异步初始化竞态导致白屏空列表
      if (items.length === 0) {
        if (defaultPluginItems.value.length === 0) {
          logger.warn('launcher', '默认插件列表为空（可能仍在初始化）');
        }
        return;
      }
      defaultPluginItems.value = items;
      writeCachedDefaultItems(items);
    }
    catch (e) {
      isListLoading.value = false;
      logger.error('launcher', '加载默认插件列表失败', e);
      // 保留缓存，避免清空成白屏空列表
    }
  }

  /** 插件启用/禁用状态变化后，重新拉取后端过滤结果 */
  watch(
    () => pluginsStore.plugins.map(p => `${p.id}:${p.enabled}`).join(','),
    () => {
      void loadDefaultPluginItems();
    },
  );

  /** 滚动接近底部时加载更多内置插件 */
  function handleLoadMore() {
    if (hasQuery.value || pastedImage.value)
      return;
    if (visibleCount.value >= defaultPluginItems.value.length)
      return;
    visibleCount.value += LOAD_MORE_STEP;
  }

  /** 退出搜索回到默认列表时，重置分页与选中索引 */
  watch(hasQuery, (has) => {
    if (!has && !pastedImage.value) {
      visibleCount.value = DEFAULT_VISIBLE_COUNT;
      searchStore.selectedIndex = -1;
    }
  });

  /** 重置分页状态 */
  function resetVisibleCount() {
    visibleCount.value = DEFAULT_VISIBLE_COUNT;
  }

  return {
    displayResults,
    hasQuery,
    selectedItem,
    visibleCount,
    defaultPluginItems,
    isListLoading,
    loadDefaultPluginItems,
    handleLoadMore,
    resetVisibleCount,
  };
}
