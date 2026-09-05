// @author ygw
import { defineStore } from 'pinia';
import { ref, watch, onUnmounted } from 'vue';
import { searchItems, calculate, searchClipboard } from '@/services/tauri';
import type { SearchItem } from '@/types';
import { logger } from '@/utils/logger';

/**
 * 搜索防抖时间（毫秒）
 * 150ms 在输入流畅度和 IPC 频率间取得平衡（原 100ms 过于频繁）
 */
const SEARCH_DEBOUNCE_MS = 150;

/** 剪贴板搜索额外延迟（毫秒），避免与主搜索叠加 */
const CLIPBOARD_EXTRA_DELAY_MS = 200;

/** 判断输入是否可能是数学表达式 */
function looksLikeMathExpr(q: string): boolean {
  if (!q.trim()) return false;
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
  /** 剪贴板搜索定时器（独立防抖，避免与主搜索叠加） */
  let clipboardTimer: ReturnType<typeof setTimeout> | null = null;
  /** 请求序号，用于丢弃过期响应，避免竞态 */
  let requestSeq = 0;

  /**
   * 执行 mainPush 匹配 — 计算器即时推送，剪贴板延迟推送
   * @param q 搜索关键词
   * @param seq 请求序号，用于丢弃过期结果
   */
  async function runMainPush(q: string, seq: number) {
    const items: SearchItem[] = [];
    if (!q.trim()) {
      pushResults.value = [];
      return;
    }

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

    // 先推送计算结果（不等剪贴板）
    if (seq === requestSeq) {
      pushResults.value = items;
    }

    // 剪贴板搜索：独立延迟，避免每次 keystroke 都查 DB
    if (q.trim().length >= 2) {
      if (clipboardTimer) clearTimeout(clipboardTimer);
      clipboardTimer = setTimeout(async () => {
        if (seq !== requestSeq) return;
        try {
          const clips = await searchClipboard(q.trim(), 3);
          if (seq !== requestSeq) return;
          const clipItems: SearchItem[] = clips.map((clip, i) => {
            const preview = clip.content.length > 60 ? clip.content.slice(0, 60) + '...' : clip.content;
            return {
              id: `__clip_${clip.id}__`,
              title: preview,
              subtitle: `剪贴板 · ${clip.content_type} · ${clip.created_at?.slice(5, 16) ?? ''}`,
              item_type: 'push' as const,
              icon: 'clipboard',
              score: 900 - i,
              keywords: [],
              plugin_id: 'clipboard-history',
            };
          });
          if (seq === requestSeq) {
            // 保留已有的计算结果，追加剪贴板结果
            const calcItems = pushResults.value.filter(r => r.id === '__calc_result__');
            pushResults.value = [...calcItems, ...clipItems];
          }
        } catch {
          // 剪贴板搜索失败忽略
        }
      }, CLIPBOARD_EXTRA_DELAY_MS);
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
    if (clipboardTimer) clearTimeout(clipboardTimer);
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
