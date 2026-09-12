// @author ixxxxoooo
import type { SearchItem } from '@/types';
import { defineStore } from 'pinia';
import { onScopeDispose, ref, shallowRef, watch } from 'vue';
import { getPluginRtSetting } from '@/composables/usePluginRuntimeSettings';
import { calculate, convertUnits, dictLookup, matchContentAll, searchItems } from '@/services/tauri';
import { logger } from '@/utils/logger';

/**
 * 搜索防抖时间（毫秒）
 * 内存索引搜索用较短防抖；文件搜索在 Launcher 侧单独 450ms
 */
const SEARCH_DEBOUNCE_MS = 150;

/** 判断输入是否可能是数学表达式 */
function looksLikeMathExpr(q: string): boolean {
  if (!q.trim())
    return false;
  return /^[\d\s()+\-*/%.^]+$/.test(q.trim()) && /[+\-*/^%]/.test(q);
}

/** 判断输入是否像单位 / 温度 / 货币换算（可选货币符号 + 数字 + 单位/中文） */
function looksLikeConversion(q: string): boolean {
  const s = q.trim();
  if (!s)
    return false;
  // 需有数字，且数字后出现单位暗示：拉丁字母、温度符号、货币符号或中文
  return /^[$¥€£]?\s*\d/.test(s) && /[a-z°$¥€£\u4E00-\u9FFF]/i.test(s);
}

export const useSearchStore = defineStore('search', () => {
  const query = ref('');
  const results = shallowRef<SearchItem[]>([]);
  /** mainPush 推送结果（计算器、即时查词等） */
  const pushResults = shallowRef<SearchItem[]>([]);
  const selectedIndex = ref(0);
  const isLoading = ref(false);

  /** 防抖搜索定时器 */
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** 请求序号，用于丢弃过期响应，避免竞态 */
  let requestSeq = 0;
  let keywordResults: SearchItem[] = [];
  let contentResults: SearchItem[] = [];

  /** 两条查询独立完成；精确内容识别优先，同一功能只展示一次。 */
  function publishResults(seq: number): void {
    if (seq !== requestSeq)
      return;
    const matchedPlugins = new Set(contentResults.map(item => item.plugin_id));
    const seen = new Set<string>();
    results.value = [...contentResults, ...keywordResults.filter(item => !matchedPlugins.has(item.id))].filter(
      (item) => {
        if (seen.has(item.id))
          return false;
        seen.add(item.id);
        return true;
      },
    );
    selectedIndex.value = 0;
  }

  /** 复用插件声明和后台匹配器；泛文本推荐仍由显式粘贴入口处理。 */
  async function runContentSearch(text: string, seq: number): Promise<void> {
    if (!text.trim())
      return;
    try {
      const matches = await matchContentAll(text);
      if (seq !== requestSeq)
        return;
      contentResults = matches
        .filter(match => match.match_type === 'regex')
        .map(match => ({
          id: `${match.plugin_id}:${match.feature_code}`,
          title: match.label || match.plugin_name,
          subtitle: match.plugin_name,
          icon: match.plugin_icon,
          item_type: 'plugin',
          keywords: [],
          score: 500,
          plugin_id: match.plugin_id,
          content_match: { text, feature_code: match.feature_code, match_type: match.match_type },
        }));
      publishResults(seq);
    }
    catch (error: unknown) {
      logger.warn('search', '内容识别失败，保留关键词搜索结果', error);
    }
  }

  /**
   * 执行 mainPush 匹配 — 计算器即时计算结果推送与词典单词即时查询推送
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
        if (seq !== requestSeq)
          return; // 已过期，丢弃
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
      }
      catch (e: unknown) {
        logger.debug('search', '计算器推送失败（可忽略）', e);
      }
    }

    // 单位 / 温度 / 货币换算：内联即时答案（对标 Spotlight）
    if (looksLikeConversion(q)) {
      try {
        const conv = await convertUnits(q.trim());
        if (seq !== requestSeq)
          return; // 已过期，丢弃
        if (conv && conv.results.length > 0) {
          items.push({
            id: '__convert_result__',
            title: conv.results[0],
            subtitle: conv.results.length > 1 ? conv.results.slice(1).join(' · ') : conv.input,
            item_type: 'push',
            icon: 'arrow-right-left',
            score: 998,
            keywords: [],
            plugin_id: null,
          });
        }
      }
      catch (e: unknown) {
        logger.debug('search', '换算推送失败（可忽略）', e);
      }
    }

    // 简明词典：输入符合英文单词或显式查词前缀时即时查询推送（克制、极简、优雅）
    const trimmed = q.trim();
    let wordCandidate: string | null = null;
    let isExplicit = false;
    const lower = trimmed.toLowerCase();

    if (trimmed.startsWith('?') || trimmed.startsWith('？')) {
      wordCandidate = trimmed.slice(1).trim();
      isExplicit = true;
    }
    else if (lower.startsWith('dict ') || lower.startsWith('dict:')) {
      wordCandidate = trimmed.slice(5).trim();
      isExplicit = true;
    }
    else if (trimmed.startsWith('查词 ') || trimmed.startsWith('词典 ')) {
      wordCandidate = trimmed.slice(3).trim();
      isExplicit = true;
    }
    else if (/^[a-z'-]{3,35}$/i.test(trimmed)) {
      // 纯英文且长度 >= 3，视为隐式单词候选
      wordCandidate = trimmed;
      isExplicit = false;
    }

    if (wordCandidate) {
      try {
        const def = await dictLookup(wordCandidate);
        if (seq !== requestSeq)
          return;
        if (def) {
          // 提取极简纯净中文释义，严格限制在一行（<= 35 字符），剔除所有例句与杂质
          const rawMeaning = (def.brief_cn || def.definition || '')
            .split(/[\r\n]+/)[0]
            .replace(/▸.*$/, '')
            .trim();
          const cleanSubtitle = rawMeaning.length > 35 ? `${rawMeaning.slice(0, 35)}...` : rawMeaning;

          items.push({
            id: `__dict_result__:${def.word}`,
            title: `${def.word}${def.phonetic ? `  /${def.phonetic}/` : ''}`,
            subtitle: cleanSubtitle,
            item_type: 'push',
            icon: 'book-open',
            // 显式查词 score 1000；隐式查到释义同样置顶（score 900），即时答案优先于普通应用/插件结果
            score: isExplicit ? 1000 : 900,
            keywords: [def.word],
            plugin_id: null,
          });
        }
      }
      catch (e: unknown) {
        logger.debug('search', '词典查询失败（可忽略）', e);
      }
    }

    // 过滤掉未被授权推送的插件结果（内置推送如计算器 plugin_id 为 null，始终允许）
    const filtered: SearchItem[] = [];
    for (const item of items) {
      if (!item.plugin_id) {
        filtered.push(item);
      }
      else {
        const allowed = await getPluginRtSetting(item.plugin_id, 'allow_push');
        if (allowed)
          filtered.push(item);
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
  async function runSearch(q: string, seq = ++requestSeq) {
    if (seq !== requestSeq)
      return;
    keywordResults = [];
    contentResults = [];
    // 仅首次加载（无旧结果）时才显示 loading，避免输入过程中结果区域闪烁
    if (results.value.length === 0) {
      isLoading.value = true;
    }
    logger.debug('search', `开始搜索: ${q.length} 字符 (seq=${seq})`);
    const contentRequest = runContentSearch(q, seq);
    try {
      void runMainPush(q, seq).catch((error: unknown) => logger.warn('search', '即时推送失败', error));
      // JSON 类结构交给后台内容匹配，避免对大段原文执行应用名称模糊搜索。
      const trimmed = q.trimStart();
      const items = trimmed.startsWith('{') || trimmed.startsWith('[') ? [] : await searchItems(q);
      // 仅当本次请求仍是最新时才应用结果
      if (seq === requestSeq) {
        keywordResults = items;
        publishResults(seq);
        logger.debug('search', `搜索完成: ${items.length} 条结果 (seq=${seq})`);
      }
    }
    catch (e) {
      if (seq === requestSeq) {
        logger.error('search', '搜索失败', e);
      }
    }
    finally {
      await contentRequest;
      if (seq === requestSeq) {
        isLoading.value = false;
      }
    }
  }

  watch(
    query,
    (newQuery) => {
      const seq = ++requestSeq;
      contentResults = [];
      if (searchTimer)
        clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        // 防抖窗口内保留旧结果（含内容匹配项），避免快速输入时结果区反复闪动；
        // 仅在真正执行新搜索前撤销过期内容快照，防止按 Enter 激活旧功能。
        results.value = results.value.filter(item => !item.content_match);
        void runSearch(newQuery, seq);
      }, SEARCH_DEBOUNCE_MS);
    },
    { flush: 'sync' },
  );

  /** 总结果数量（pushResults + results） */
  function totalCount() {
    return pushResults.value.length + results.value.length;
  }

  /** 选中下一项 */
  function selectNext() {
    if (selectedIndex.value < totalCount() - 1)
      selectedIndex.value++;
  }

  /** 选中上一项 */
  function selectPrev() {
    if (selectedIndex.value > 0)
      selectedIndex.value--;
  }

  /** 清空搜索状态（立即清空搜索词与结果，并触发重新加载） */
  function clearSearch(immediate = true) {
    if (searchTimer) {
      clearTimeout(searchTimer);
      searchTimer = null;
    }
    query.value = '';
    results.value = [];
    keywordResults = [];
    contentResults = [];
    pushResults.value = [];
    selectedIndex.value = 0;
    if (immediate) {
      void runSearch('');
    }
  }

  /** 立即加载默认列表 */
  async function initSearch() {
    await runSearch(query.value);
  }

  onScopeDispose(() => {
    requestSeq++;
    if (searchTimer)
      clearTimeout(searchTimer);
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
