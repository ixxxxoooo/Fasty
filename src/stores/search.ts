// @author ygw
import { defineStore } from 'pinia';
import { ref, watch, onUnmounted } from 'vue';
import { searchItems } from '@/services/tauri';
import type { SearchItem } from '@/types';
import { logger } from '@/utils/logger';

/** 搜索防抖时间（毫秒）— Rust 内存搜索很快，但 IPC 往返仍是成本，100ms 兼顾响应与频率 */
const SEARCH_DEBOUNCE_MS = 100;

export const useSearchStore = defineStore('search', () => {
  const query = ref('');
  const results = ref<SearchItem[]>([]);
  const selectedIndex = ref(0);
  const isLoading = ref(false);

  /** 防抖搜索定时器 */
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** 请求序号，用于丢弃过期响应，避免竞态 */
  let requestSeq = 0;

  /**
   * 执行搜索请求
   * @param q 搜索关键词
   */
  async function runSearch(q: string) {
    const seq = ++requestSeq;
    // 仅首次加载（无旧结果）时才显示 loading，避免输入过程中结果区域闪烁
    if (results.value.length === 0) {
      isLoading.value = true;
    }
    logger.debug('search', `开始搜索: "${q}" (seq=${seq})`);
    try {
      const items = await searchItems(q);
      // 仅当本次请求仍是最新时才应用结果
      if (seq === requestSeq) {
        results.value = items;
        selectedIndex.value = 0;
        logger.debug('search', `搜索完成: ${items.length} 条结果 (seq=${seq})`);
      }
    } catch (e) {
      if (seq === requestSeq) {
        logger.error('search', '搜索失败', e);
      }
    } finally {
      if (seq === requestSeq) {
        isLoading.value = false;
      }
    }
  }

  watch(query, (newQuery) => {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      void runSearch(newQuery);
    }, SEARCH_DEBOUNCE_MS);
  });

  /** 选中下一项 */
  function selectNext() {
    if (selectedIndex.value < results.value.length - 1) selectedIndex.value++;
  }

  /** 选中上一项 */
  function selectPrev() {
    if (selectedIndex.value > 0) selectedIndex.value--;
  }

  /** 清空搜索状态（触发防抖，自动加载默认列表） */
  function clearSearch() {
    query.value = '';
  }

  /** 立即加载默认列表 */
  async function initSearch() {
    await runSearch(query.value);
  }

  onUnmounted(() => {
    if (searchTimer) clearTimeout(searchTimer);
  });

  return {
    query,
    results,
    selectedIndex,
    isLoading,
    selectNext,
    selectPrev,
    clearSearch,
    initSearch,
  };
});