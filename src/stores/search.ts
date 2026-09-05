// @author ygw
import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { searchItems } from '@/services/tauri';
import type { SearchItem } from '@/types';

export const useSearchStore = defineStore('search', () => {
  const query = ref('');
  const results = ref<SearchItem[]>([]);
  const selectedIndex = ref(0);
  const isLoading = ref(false);

  /** 防抖搜索定时器 */
  let searchTimer: ReturnType<typeof setTimeout> | null = null;

  watch(query, (newQuery) => {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      isLoading.value = true;
      try {
        results.value = await searchItems(newQuery);
      } catch (e) {
        console.error('搜索失败:', e);
      } finally {
        isLoading.value = false;
      }
      selectedIndex.value = 0;
    }, 30);
  });

  /** 选中下一项 */
  function selectNext() {
    if (selectedIndex.value < results.value.length - 1) selectedIndex.value++;
  }

  /** 选中上一项 */
  function selectPrev() {
    if (selectedIndex.value > 0) selectedIndex.value--;
  }

  /** 重置选中索引 */
  function resetSelection() {
    selectedIndex.value = 0;
  }

  /** 清空搜索状态 */
  function clearSearch() {
    query.value = '';
    results.value = [];
    selectedIndex.value = 0;
  }

  /** 初始化加载默认列表 */
  async function initSearch() {
    isLoading.value = true;
    try {
      results.value = await searchItems('');
    } catch (e) {
      console.error('加载默认列表失败:', e);
    } finally {
      isLoading.value = false;
    }
  }

  return {
    query,
    results,
    selectedIndex,
    isLoading,
    selectNext,
    selectPrev,
    resetSelection,
    clearSearch,
    initSearch,
  };
});
