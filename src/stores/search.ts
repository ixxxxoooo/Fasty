// @author ygw
import { defineStore } from 'pinia';
import { ref, watch, onUnmounted } from 'vue';
import { searchItems, calculate, searchClipboard } from '@/services/tauri';
import type { SearchItem } from '@/types';
import { logger } from '@/utils/logger';

/** 搜索防抖时间（毫秒）— Rust 内存搜索很快，但 IPC 往返仍是成本，100ms 兼顾响应与频率 */
const SEARCH_DEBOUNCE_MS = 100;

/** 判断输入是否可能是数学表达式 */
function looksLikeMathExpr(q: string): boolean {
  if (!q.trim()) return false;
  // 包含运算符或纯数字，且不含中文/字母开头
  return /^[\d\s()+\-*/%.^]+$/.test(q.trim()) && /[+\-*/^%]/.test(q);
}

export const useSearchStore = defineStore('search', () => {
  const query = ref('');
  const results = ref<SearchItem[]>([]);
  /** mainPush 推送结果（计算器、剪贴板等） */
  const pushResults = ref<SearchItem[]>([]);
  const selectedIndex = ref(0);
  const isLoading = ref(false);

  /** 防抖搜索定时器 */
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** 请求序号，用于丢弃过期响应，避免竞态 */
  let requestSeq = 0;

  /**
   * 执行 mainPush 匹配 — 计算器、剪贴板搜索
   * @param q 搜索关键词
   */
  async function runMainPush(q: string) {
    const items: SearchItem[] = [];
    if (!q.trim()) {
      pushResults.value = [];
      return;
    }

    // 计算器：输入看起来像数学表达式时尝试计算
    if (looksLikeMathExpr(q)) {
      try {
        const r = await calculate(q.trim());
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

    // 剪贴板搜索：输入长度 >= 2 时搜索剪贴板历史
    if (q.trim().length >= 2) {
      try {
        const clips = await searchClipboard(q.trim(), 3);
        for (const clip of clips) {
          const preview = clip.content.length > 60 ? clip.content.slice(0, 60) + '...' : clip.content;
          items.push({
            id: `__clip_${clip.id}__`,
            title: preview,
            subtitle: `剪贴板 · ${clip.content_type} · ${clip.created_at?.slice(5, 16) ?? ''}`,
            item_type: 'push',
            icon: 'clipboard',
            score: 900 - items.length,
            keywords: [],
            plugin_id: 'clipboard-history',
          });
        }
      } catch {
        // 剪贴板搜索失败忽略
      }
    }

    pushResults.value = items;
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
        runMainPush(q),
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