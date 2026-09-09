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
import { buildDefaultItemsFromPlugins } from '@/utils/buildDefaultPluginItems';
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
   * pluginsStore 驱动的前端兜底列表（独立 computed，始终被追踪）
   *
   * 关键设计：将其作为独立 computed 而非条件分支内内联调用，
   * 确保 displayResults 对 pluginsStore.plugins 有**始终激活的响应式依赖**——
   * 即使 defaultPluginItems 非空，displayResults 也会追踪此 computed，
   * 防止 Vue 在条件分支中丢失依赖导致后续兜底失效。
   */
  const storeBasedItems = computed<SearchItem[]>(() => {
    return buildDefaultItemsFromPlugins(pluginsStore.plugins);
  });

  /**
   * 展示列表：
   * - 粘贴图片中 → 图片专属操作推荐列表
   * - 有搜索词 → 搜索结果 + 计算器推送
   * - 无搜索词 → 最近使用（倒序）置顶 + 内置插件列表（懒加载分页）
   *
   * 「始终双源」策略：同时读取 defaultPluginItems（IPC）和 storeBasedItems（pluginsStore），
   * 取条数更多的那个，彻底杜绝「只剩最近使用 + 大片空白」的问题。
   */
  const displayResults = computed(() => {
    if (pastedImage.value) {
      return imageActionItems.value;
    }
    if (hasQuery.value) {
      const push = searchStore.pushResults;
      if (push.length === 0)
        return searchStore.results;
      const highPush = push.filter(p => (p.score ?? 0) >= 500);
      const lowPush = push.filter(p => (p.score ?? 0) < 500);
      return [...highPush, ...searchStore.results, ...lowPush];
    }
    const recent = recentStore.topRecent.map(item => ({
      ...item,
      subtitle: item.subtitle || t('common.recentUsage'),
    }));
    const recentIds = new Set(recent.map(i => i.id));

    // 始终读取两个源（确保两者都作为响应式依赖被追踪）
    const ipcBuiltins = defaultPluginItems.value.filter(i => !recentIds.has(i.id));
    const storeBuiltins = storeBasedItems.value.filter(i => !recentIds.has(i.id));

    // 取条数更多的那个，保证列表永远不会只剩最近使用
    const builtins = ipcBuiltins.length >= storeBuiltins.length ? ipcBuiltins : storeBuiltins;

    // ── 诊断日志：两个源都为空时记录，辅助定位根因 ──
    if (builtins.length === 0) {
      logger.warn('launcher', '[displayResults] builtins=0, 两个数据源均为空', {
        defaultLen: defaultPluginItems.value.length,
        storeLen: storeBasedItems.value.length,
        pluginsLen: pluginsStore.plugins.length,
        recentLen: recent.length,
        recentIds: [...recentIds],
      });
    }

    return [...recent, ...builtins.slice(0, visibleCount.value)];
  });

  /** 当前选中项 */
  const selectedItem = computed(() => {
    return displayResults.value[searchStore.selectedIndex] ?? null;
  });

  /** 加载默认插件列表（先展示缓存，再后台刷新） */
  async function loadDefaultPluginItems() {
    try {
      if (defaultPluginItems.value.length === 0 && !hasQuery.value) {
        isListLoading.value = true;
      }
      const items = await getDefaultPluginItems();
      isListLoading.value = false;
      // 空结果不覆盖已有列表，避免异步竞态导致白屏空列表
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
    const total = Math.max(defaultPluginItems.value.length, storeBasedItems.value.length);
    if (visibleCount.value >= total)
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
