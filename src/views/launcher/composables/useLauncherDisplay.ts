// @author ixxxxoooo
// Launcher 搜索结果展示 — 默认列表、分页与展示逻辑

import type { ComputedRef, Ref } from 'vue';
import type { PastedImageData } from '@/components/search/SearchInput.vue';
import type { SearchItem } from '@/types';
import { computed, ref, shallowRef, watch } from 'vue';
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
  const defaultPluginItems = shallowRef<SearchItem[]>(readCachedDefaultItems() ?? []);

  /** 默认列表是否仍在首次加载（无缓存时展示骨架，避免空白感） */
  const isListLoading = ref(false);

  /** 是否有搜索词 */
  const hasQuery = computed(() => searchStore.query.trim().length > 0);

  /**
   * pluginsStore 驱动的前端兜底列表（独立 computed，始终被追踪）
   * 保证 displayResults 对 pluginsStore 有始终激活的响应式依赖，
   * 避免 IPC 空结果时主窗只剩「最近使用」+ 大片空白。
   */
  const storeBasedItems = computed<SearchItem[]>(() => {
    return buildDefaultItemsFromPlugins(pluginsStore.plugins);
  });

  /**
   * 展示列表：
   * - 粘贴图片中 → 图片专属操作推荐列表
   * - 有搜索词 → 搜索结果 + 计算器推送
   * - 无搜索词 → 最近使用置顶 + 内置插件（IPC 与 pluginsStore 取更完整的一侧）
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
    const ipcBuiltins = defaultPluginItems.value.filter(i => !recentIds.has(i.id));
    const storeBuiltins = storeBasedItems.value.filter(i => !recentIds.has(i.id));
    const builtins = ipcBuiltins.length >= storeBuiltins.length ? ipcBuiltins : storeBuiltins;
    return [...recent, ...builtins.slice(0, visibleCount.value)];
  });

  /** 当前选中项 */
  const selectedItem = computed(() => {
    return displayResults.value[searchStore.selectedIndex] ?? null;
  });

  /** 加载默认插件列表（空结果时短暂重试，并用 pluginsStore 兜底写入） */
  async function loadDefaultPluginItems() {
    try {
      if (defaultPluginItems.value.length === 0 && !hasQuery.value) {
        isListLoading.value = true;
      }

      let items: SearchItem[] = [];
      for (let attempt = 0; attempt < 3; attempt++) {
        items = await getDefaultPluginItems();
        if (items.length > 0)
          break;
        if (attempt < 2) {
          await new Promise<void>(resolve => setTimeout(resolve, 150 * (attempt + 1)));
        }
      }

      // IPC 仍空时，用已加载的 pluginsStore 兜底写入，保证列表可渲染
      if (items.length === 0) {
        const fromStore = buildDefaultItemsFromPlugins(pluginsStore.plugins);
        if (fromStore.length > 0) {
          items = fromStore;
          logger.info('launcher', `默认列表 IPC 为空，已用 pluginsStore 兜底 ${items.length} 条`);
        }
      }

      isListLoading.value = false;
      if (items.length === 0) {
        logger.warn('launcher', '默认插件列表为空（IPC 与 store 均无数据）', {
          storePlugins: pluginsStore.plugins.length,
        });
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

  /** 确保插件 store 与默认列表都就绪（呼出/激活时调用） */
  async function ensureDefaultListReady() {
    if (pluginsStore.plugins.length === 0) {
      await pluginsStore.loadPlugins(true);
    }
    await loadDefaultPluginItems();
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
    const maxLen = Math.max(defaultPluginItems.value.length, storeBasedItems.value.length);
    if (visibleCount.value >= maxLen)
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
    ensureDefaultListReady,
    handleLoadMore,
    resetVisibleCount,
  };
}
