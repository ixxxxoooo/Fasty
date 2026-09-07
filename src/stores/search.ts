// @author ixxxxoooo
import { defineStore } from 'pinia';
import { ref, watch, onUnmounted } from 'vue';
import { searchItems, calculate } from '@/services/tauri';
import type { SearchItem } from '@/types';
import { logger } from '@/utils/logger';
import { getPluginRtSetting } from '@/composables/usePluginRuntimeSettings';

/**
 * 搜索防抖时间（毫秒）
 * 内存索引搜索用较短防抖；文件搜索在 Launcher 侧单独 450ms
 */
const SEARCH_DEBOUNCE_MS = 120;

/** 判断输入是否可能是数学表达式 */
function looksLikeMathExpr(q: string): boolean {
  if (!q.trim()) return false;
  return /^[\d\s()+\-*/%.^]+$/.test(q.trim()) && /[+\-*/^%]/.test(q);
}

export const useSearchStore = defineStore('search', () => {
  const query = ref('');
  const results = ref<SearchItem[]>([]);
  /** mainPush 推送结果（计算器等即时计算，不再混入剪贴板） */
  const pushResults = ref<SearchItem[]>([]);
  const selectedIndex = ref(0);
  const isLoading = ref(false);

  /** 防抖搜索定时器 */
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** 请求序号，用于丢弃过期响应，避免竞态 */
  let requestSeq = 0;

  /**
   * 执行 mainPush 匹配 — 计算器即时计算结果推送
   * @param q 搜索关键词
   * @param seq 请求序号，用于丢弃过期结果
   */
  async function runMainPush(q: string, seq: number) {
    if (!q.trim()) {
      pushResults.value = [];
      return;
    }

    const items: SearchItem[] = [];

    // 计算器：输入看起来像数学表达式时即时计算（轻量操作）
    if (looksLikeMathExpr(q)) {
      try {
        const r = await calculate(q.trim());
        if (seq !== requestSeq) return; // 已过期，丢弃
        if (r.success && r.data) {
          items.push({
            id: '__calc_result__',
            title: `= ${r.data}`,
            subtitle: `计算结果: ${q.trim()}`,
            item_type: 'push',
            icon: 'calculator',
            score: 999,
            keywords: [],
            plugin_id: null,
          });
        }
      } catch {
        // 计算失败忽略
      }
    }

    // 过滤掉未被授权推送的插件结果（内置推送如计算器 plugin_id 为 null，始终允许）
    const filtered: SearchItem[] = [];
    for (const item of items) {
      if (!item.plugin_id) {
        filtered.push(item);
      } else {
        const allowed = await getPluginRtSetting(item.plugin_id, 'allow_push');
        if (allowed) filtered.push(item);
      }
    }

    if (seq === requestSeq) {
      pushResults.value = filtered;
    }
  }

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
      const [items] = await Promise.all([
        searchItems(q),
        runMainPush(q, seq),
      ]);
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

  /** 总结果数量（pushResults + results） */
  function totalCount() {
    return pushResults.value.length + results.value.length;
  }

  /** 选中下一项 */
  function selectNext() {
    if (selectedIndex.value < totalCount() - 1) selectedIndex.value++;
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
    pushResults,
    selectedIndex,
    isLoading,
    selectNext,
    selectPrev,
    clearSearch,
    initSearch,
  };
});
