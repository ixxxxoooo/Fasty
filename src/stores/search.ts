// @author ygw
import { defineStore } from 'pinia';
import { ref, watch, onUnmounted } from 'vue';
import { searchItems } from '@/services/tauri';
import type { SearchItem } from '@/types';

/** 搜索防抖时间（毫秒）— Rust 内存搜索极快，无需长防抖 */
const SEARCH_DEBOUNCE_MS = 30;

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
    isLoading.value = true;
    try {
      const items = await searchItems(q);
      // 仅当本次请求仍是最新时才应用结果
      if (seq === requestSeq) {
        results.value = items;
        selectedIndex.value = 0;
      }
    } catch (e) {
      if (seq === requestSeq) {
        console.error('搜索失败:', e);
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
  function initSearch() {
    void runSearch(query.value);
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