<!-- @author ixxxxoooo -->
<!-- 简明英汉词典 — 纳秒级离线查词、英文模糊匹配、汉英反向查询、原生发音与主从联动布局 -->
<script setup lang="ts">
import type { WordDefinition } from '@/services/tauri';
import { BookOpen, Check, Clock, Copy, Languages, Search, Sparkles, Trash2, Volume2, X } from 'lucide-vue-next';
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { dictSearch } from '@/services/tauri';
import { logger } from '@/utils/logger';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();

/** 插件数据共享（分离窗口或超级面板跳转时携带数据） */
const pluginData = inject<Record<string, string>>('pluginData', {});

/** 搜索输入框与状态 */
const inputRef = ref<HTMLInputElement | null>(null);
const searchWord = ref('');
const searchResults = ref<WordDefinition[]>([]);
const selectedIndex = ref(0);
const hasSearched = ref(false);
const isSpeaking = ref(false);
const copiedField = ref<'word' | 'definition' | null>(null);
let copyTimer: ReturnType<typeof setTimeout> | null = null;
let searchTimer: ReturnType<typeof setTimeout> | null = null;

/** 历史记录最大保留数量 */
const MAX_HISTORY = 30;
const HISTORY_STORAGE_KEY = 'fasty_dictionary_history';

/** 搜索历史列表 */
const searchHistory = ref<string[]>([]);

/** 当前选中的词条 */
const currentResult = computed<WordDefinition | null>(() => {
  if (searchResults.value.length === 0)
    return null;
  const idx = Math.min(Math.max(0, selectedIndex.value), searchResults.value.length - 1);
  return searchResults.value[idx] || null;
});

/** 是否处于中文反查模式 */
const isChineseSearch = computed(() => {
  const q = searchWord.value.trim();
  return q.length > 0 && /[\u4e00-\u9fa5]/.test(q);
});

/** 结构化释义条目 */
interface ParsedDefinition {
  pos?: string
  meaning: string
}

/** 词性规范化映射表 */
const POS_MAP: Record<string, string> = {
  noun: 'n.',
  verb: 'v.',
  adjective: 'adj.',
  adverb: 'adv.',
  preposition: 'prep.',
  conjunction: 'conj.',
  pronoun: 'pron.',
  interjection: 'interj.',
};

/** 提取独立例句列表 */
const extractedExamples = computed<string[]>(() => {
  if (!currentResult.value)
    return [];
  if (currentResult.value.examples && currentResult.value.examples.length > 0) {
    return currentResult.value.examples;
  }
  const raw = currentResult.value.definition || '';
  const lines = raw.split(/[\r\n]+/).map(l => l.trim());
  const list: string[] = [];
  for (const l of lines) {
    if (l.startsWith('▸')) {
      const cleaned = l.replace(/^▸\s*/, '').trim();
      if (cleaned)
        list.push(cleaned);
    }
  }
  return list;
});

/** 将当前条目的释义拆分为结构化列表（去除例句行，按词性规整呈现） */
const parsedDefinitions = computed<ParsedDefinition[]>(() => {
  if (!currentResult.value?.definition)
    return [];
  const raw = currentResult.value.definition;
  const lines = raw
    .split(/[\r\n]+/)
    .map(l => l.trim())
    .filter(Boolean);
  const items: ParsedDefinition[] = [];

  for (const line of lines) {
    // 忽略 ▸ 开头的例句行，例句在单独卡片中展示
    if (line.startsWith('▸'))
      continue;

    const firstSpace = line.indexOf(' ');
    if (firstSpace > 0) {
      const firstWord = line.slice(0, firstSpace);
      const rest = line.slice(firstSpace + 1).trim();

      // 匹配缩写词性：n. / v. / adj. 等
      if (/^[a-z]{1,6}\.$/i.test(firstWord)) {
        items.push({ pos: firstWord, meaning: rest });
        continue;
      }

      // 匹配全拼词性：noun / verb / adjective 等
      const lowerWord = firstWord.toLowerCase();
      if (POS_MAP[lowerWord]) {
        items.push({ pos: POS_MAP[lowerWord], meaning: rest });
        continue;
      }
    }

    items.push({ meaning: line });
  }
  return items;
});

/** 词形还原提示（例如输入 went，原形是 go） */
const lemmaTip = computed(() => {
  if (!currentResult.value || isChineseSearch.value)
    return null;
  const inputNorm = searchWord.value.trim().toLowerCase();
  const resNorm = currentResult.value.word.trim().toLowerCase();
  if (inputNorm && resNorm && inputNorm !== resNorm) {
    return currentResult.value.word;
  }
  return null;
});

/** 加载搜索历史 */
function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        searchHistory.value = parsed.slice(0, MAX_HISTORY);
      }
    }
  }
  catch (e) {
    logger.warn('dictionary', '加载历史记录失败', e);
  }
}

/** 保存搜索历史 */
function saveHistory(word: string) {
  const normalized = word.trim();
  if (!normalized)
    return;
  const filtered = searchHistory.value.filter(w => w.toLowerCase() !== normalized.toLowerCase());
  searchHistory.value = [normalized, ...filtered].slice(0, MAX_HISTORY);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(searchHistory.value));
  }
  catch (e) {
    logger.warn('dictionary', '保存历史记录失败', e);
  }
}

/** 清空搜索历史 */
function clearHistory() {
  searchHistory.value = [];
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
  }
  catch (e) {
    logger.warn('dictionary', '清空历史记录失败', e);
  }
}

/** 删除单条历史记录 */
function removeHistoryItem(item: string, event?: Event) {
  event?.stopPropagation();
  searchHistory.value = searchHistory.value.filter(w => w !== item);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(searchHistory.value));
  }
  catch (e) {
    logger.warn('dictionary', '更新历史记录失败', e);
  }
}

/** 执行多维搜索（支持前缀、模糊与中文反查） */
async function doSearch(query: string, addToHist = false) {
  const q = query.trim();
  if (!q) {
    searchResults.value = [];
    hasSearched.value = false;
    selectedIndex.value = 0;
    return;
  }

  hasSearched.value = true;
  try {
    const list = await dictSearch(q, 30);
    searchResults.value = list;
    selectedIndex.value = 0;

    if (list.length > 0 && addToHist) {
      saveHistory(list[0].word);
    }
  }
  catch (e) {
    logger.error('dictionary', '搜索词典失败', e);
    searchResults.value = [];
  }
}

/** 输入变动处理（轻防抖实时搜索） */
function handleInputChange() {
  if (searchTimer)
    clearTimeout(searchTimer);
  const val = searchWord.value.trim();
  if (!val) {
    searchResults.value = [];
    hasSearched.value = false;
    selectedIndex.value = 0;
    return;
  }
  searchTimer = setTimeout(() => {
    doSearch(val, false);
  }, 30);
}

/** 清空输入框 */
function clearSearch() {
  searchWord.value = '';
  searchResults.value = [];
  hasSearched.value = false;
  selectedIndex.value = 0;
  inputRef.value?.focus();
}

/** 选中某个条目并记录历史 */
function selectEntry(index: number) {
  selectedIndex.value = index;
  const item = searchResults.value[index];
  if (item) {
    saveHistory(item.word);
  }
}

/** 点击历史词汇 */
function selectHistory(item: string) {
  searchWord.value = item;
  doSearch(item, true);
  inputRef.value?.focus();
}

/** 键盘向下切换条目 */
function selectNext() {
  if (searchResults.value.length === 0)
    return;
  selectedIndex.value = (selectedIndex.value + 1) % searchResults.value.length;
}

/** 键盘向上切换条目 */
function selectPrev() {
  if (searchResults.value.length === 0)
    return;
  selectedIndex.value = (selectedIndex.value - 1 + searchResults.value.length) % searchResults.value.length;
}

/** 键盘回车操作 */
function handleEnter() {
  if (currentResult.value) {
    saveHistory(currentResult.value.word);
    playPronunciation(currentResult.value.word);
  }
  else if (searchWord.value.trim()) {
    doSearch(searchWord.value.trim(), true);
  }
}

/** 原生系统语音朗读（支持英美独立口音，纯离线、零延迟） */
function playPronunciation(text?: string, lang: 'en-US' | 'en-GB' = 'en-US') {
  const toSpeak = text || currentResult.value?.word || searchWord.value;
  if (!toSpeak || typeof window === 'undefined' || !window.speechSynthesis)
    return;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(toSpeak);
    utterance.lang = lang;
    utterance.rate = 0.9;
    isSpeaking.value = true;
    utterance.onend = () => {
      isSpeaking.value = false;
    };
    utterance.onerror = () => {
      isSpeaking.value = false;
    };
    window.speechSynthesis.speak(utterance);
  }
  catch (e) {
    isSpeaking.value = false;
    logger.warn('dictionary', '发音失败', e);
  }
}

/** 一键唤起 AI 助手深度解析与场景造句 */
function openAiDeepExplain() {
  if (!currentResult.value?.word)
    return;
  const word = currentResult.value.word;
  const prompt = `请帮我深入解析英文单词 "${word}"：\n1. 词根词缀与核心释义；\n2. 3个地道常用的经典例句及中文翻译；\n3. 常用短语搭配；\n4. 常见近义词辨析。`;
  router.push({
    path: '/plugin/ai-chat',
    query: {
      initialPrompt: prompt,
      autoSubmit: 'true',
    },
  });
}

/** 快捷复制 */
async function handleCopy(type: 'word' | 'definition', text: string) {
  if (!text)
    return;
  try {
    await navigator.clipboard.writeText(text);
    copiedField.value = type;
    if (copyTimer)
      clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copiedField.value = null;
    }, 1500);
  }
  catch (e) {
    logger.warn('dictionary', '复制剪贴板失败', e);
  }
}

/** 跳转至翻译助手 */
function goToTranslator() {
  router.push({
    path: '/plugin/translator',
    query: {
      text: searchWord.value,
      initialContent: searchWord.value,
    },
  });
}

/** 提取释义的首行摘要 */
function getFirstLineSummary(def: string): string {
  if (!def)
    return '';
  const first = def.split(/[\r\n；;]+/)[0] || '';
  return first.trim();
}

/** 初始化参数同步 */
function syncInputFromExternal() {
  const externalWord
    = (route?.query?.word as string)
      || (route?.query?.text as string)
      || (route?.query?.initialContent as string)
      || pluginData.content
      || pluginData.word
      || '';

  if (externalWord && externalWord.trim() !== searchWord.value) {
    searchWord.value = externalWord.trim();
    doSearch(searchWord.value, true);
  }
}

watch(
  () => [route?.query?.word, route?.query?.text, route?.query?.initialContent, pluginData.content],
  () => {
    syncInputFromExternal();
  },
);

onMounted(() => {
  loadHistory();
  syncInputFromExternal();
  nextTick(() => {
    inputRef.value?.focus();
  });
});
</script>

<template>
  <div class="dict-container">
    <!-- 顶部搜索导航栏 -->
    <header class="dict-header">
      <div class="dict-search-wrapper">
        <Search :size="16" class="dict-search-icon" />
        <input
          ref="inputRef"
          v-model="searchWord"
          type="text"
          class="dict-search-input"
          :placeholder="t('dictionary.searchPlaceholder')"
          spellcheck="false"
          autofocus
          @input="handleInputChange"
          @keydown.down.prevent="selectNext"
          @keydown.up.prevent="selectPrev"
          @keydown.enter="handleEnter"
        >
        <button v-if="searchWord" class="dict-clear-btn" :title="t('common.clear')" @click="clearSearch">
          <X :size="14" />
        </button>
      </div>

      <!-- 智能状态指示徽章 -->
      <div v-if="isChineseSearch" class="dict-mode-badge chinese" :title="t('dictionary.reverseLookup')">
        <Languages :size="12" />
        <span>{{ t('dictionary.reverseLookup') }}</span>
      </div>
      <div
        v-else-if="hasSearched && searchResults.length > 0"
        class="dict-mode-badge matches"
        :title="t('dictionary.fuzzyMatches', { count: searchResults.length })"
      >
        <Sparkles :size="12" />
        <span>{{ t('dictionary.fuzzyMatches', { count: searchResults.length }) }}</span>
      </div>
      <div v-else class="dict-mode-badge default" :title="t('dictionary.offlineSpeedHint')">
        <Sparkles :size="12" class="sparkle-icon" />
        <span>{{ t('dictionary.offlineSpeedHint') }}</span>
      </div>
    </header>

    <!-- 主体主从分栏布局 -->
    <main class="dict-split-layout">
      <!-- 左侧主导列表：候选词列表 / 搜索历史 -->
      <aside class="dict-master-panel">
        <!-- 搜索态：候选词列表 -->
        <div v-if="searchWord && searchResults.length > 0" class="dict-candidate-list">
          <div
            v-for="(item, idx) in searchResults"
            :key="item.word + idx"
            class="dict-candidate-item"
            :class="{ 'is-selected': idx === selectedIndex }"
            @click="selectEntry(idx)"
          >
            <div class="candidate-top">
              <span class="candidate-word">{{ item.word }}</span>
              <span v-if="item.phonetic" class="candidate-phonetic">/{{ item.phonetic }}/</span>
            </div>
            <div class="candidate-def-snippet text-truncate" :title="item.brief_cn || item.definition">
              {{ item.brief_cn || getFirstLineSummary(item.definition) }}
            </div>
          </div>
        </div>

        <!-- 搜索态但未匹配到结果 -->
        <div v-else-if="searchWord && hasSearched && searchResults.length === 0" class="dict-no-match-aside">
          <BookOpen :size="24" class="text-muted" />
          <span>{{ t('dictionary.noMatchesFound') }}</span>
        </div>

        <!-- 默认态：最近搜索历史 -->
        <div v-else-if="searchHistory.length > 0" class="dict-history-panel">
          <div class="history-panel-header">
            <div class="history-title">
              <Clock :size="13" />
              <span>{{ t('dictionary.recentSearches') }}</span>
            </div>
            <button class="clear-history-btn" :title="t('dictionary.clearHistory')" @click="clearHistory">
              <Trash2 :size="12" />
              <span>{{ t('dictionary.clearHistory') }}</span>
            </button>
          </div>

          <div class="history-list">
            <div v-for="item in searchHistory" :key="item" class="history-item" @click="selectHistory(item)">
              <span class="history-text">{{ item }}</span>
              <button class="history-del-btn" :title="t('common.delete')" @click="removeHistoryItem(item, $event)">
                <X :size="12" />
              </button>
            </div>
          </div>
        </div>

        <!-- 空态提示（无输入且无历史） -->
        <div v-else class="dict-empty-aside">
          <BookOpen :size="32" class="text-muted" />
          <span class="empty-hint">{{ t('dictionary.noHistory') }}</span>
        </div>
      </aside>

      <!-- 右侧详情面板：当前选中单词详情 / 兜底界面 -->
      <section class="dict-detail-panel">
        <!-- 详情卡片 -->
        <div v-if="currentResult" class="dict-detail-content">
          <!-- 单词标头与发音 -->
          <div class="dict-word-header">
            <div class="dict-word-info">
              <h1 class="dict-word-text selectable-text">
                {{ currentResult.word }}
              </h1>

              <!-- 独立英式 / 美式发音徽章（若系统词典提供了双音标） -->
              <template v-if="currentResult.phonetic_en || currentResult.phonetic_us">
                <div v-if="currentResult.phonetic_en" class="dict-phonetic-chip">
                  <span class="chip-lang">{{ t('dictionary.phoneticEn') }}</span>
                  <span class="chip-text">/{{ currentResult.phonetic_en }}/</span>
                  <button
                    class="chip-voice-btn"
                    :title="`${t('dictionary.pronounce')} (${t('dictionary.phoneticEn')})`"
                    @click="playPronunciation(currentResult.word, 'en-GB')"
                  >
                    <Volume2 :size="12" />
                  </button>
                </div>
                <div v-if="currentResult.phonetic_us" class="dict-phonetic-chip">
                  <span class="chip-lang">{{ t('dictionary.phoneticUs') }}</span>
                  <span class="chip-text">/{{ currentResult.phonetic_us }}/</span>
                  <button
                    class="chip-voice-btn"
                    :title="`${t('dictionary.pronounce')} (${t('dictionary.phoneticUs')})`"
                    @click="playPronunciation(currentResult.word, 'en-US')"
                  >
                    <Volume2 :size="12" />
                  </button>
                </div>
              </template>

              <!-- 默认单一音标 -->
              <template v-else-if="currentResult.phonetic">
                <div class="dict-phonetic-badge">
                  <span>/{{ currentResult.phonetic }}/</span>
                </div>
                <button
                  class="dict-voice-btn"
                  :class="{ 'is-speaking': isSpeaking }"
                  :title="t('dictionary.pronounce')"
                  @click="playPronunciation(currentResult.word)"
                >
                  <Volume2 :size="16" />
                </button>
              </template>

              <span v-if="lemmaTip" class="dict-lemma-tip">
                {{ t('dictionary.lemmaHint', { lemma: lemmaTip }) }}
              </span>
            </div>

            <div class="dict-action-btns">
              <!-- AI 解析按钮 -->
              <button class="dict-pill-btn ai-btn" :title="t('dictionary.aiExplainTooltip')" @click="openAiDeepExplain">
                <Sparkles :size="13" class="text-purple" />
                <span>{{ t('dictionary.aiExplain') }}</span>
              </button>
              <button
                class="dict-pill-btn"
                :title="t('dictionary.copyWordTooltip')"
                @click="handleCopy('word', currentResult.word)"
              >
                <Check v-if="copiedField === 'word'" :size="13" class="text-green" />
                <Copy v-else :size="13" />
                <span>{{ copiedField === 'word' ? t('common.copied') : t('dictionary.copyWord') }}</span>
              </button>
              <button
                class="dict-pill-btn"
                :title="t('dictionary.copyDefinitionTooltip')"
                @click="handleCopy('definition', currentResult.definition)"
              >
                <Check v-if="copiedField === 'definition'" :size="13" class="text-green" />
                <Copy v-else :size="13" />
                <span>{{ copiedField === 'definition' ? t('common.copied') : t('dictionary.copyDefinition') }}</span>
              </button>
            </div>
          </div>

          <!-- 结构化词性释义与例句列表 -->
          <div class="dict-definitions-scroll">
            <div class="dict-definitions-list">
              <div v-for="(item, idx) in parsedDefinitions" :key="idx" class="dict-def-row">
                <span v-if="item.pos" class="dict-pos-tag">{{ item.pos }}</span>
                <span class="dict-meaning-text selectable-text">{{ item.meaning }}</span>
              </div>
            </div>

            <!-- 权威例句分块卡片 -->
            <div v-if="extractedExamples.length > 0" class="dict-examples-section">
              <div class="examples-header">
                <BookOpen :size="13" class="text-blue" />
                <span>{{ t('dictionary.examples') }}</span>
              </div>
              <div class="examples-list">
                <div v-for="(ex, eIdx) in extractedExamples" :key="eIdx" class="example-row">
                  <span class="example-bullet">{{ eIdx + 1 }}.</span>
                  <p class="example-content selectable-text">
                    {{ ex }}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 未找到匹配项（搜索了但无结果） -->
        <div v-else-if="hasSearched && searchWord" class="dict-empty-state">
          <div class="dict-empty-icon">
            <BookOpen :size="40" />
          </div>
          <p class="dict-empty-title">
            {{ t('dictionary.notFound') }}
          </p>
          <p class="dict-empty-sub">
            "{{ searchWord }}"
          </p>
          <button class="dict-transfer-btn" @click="goToTranslator">
            <Languages :size="14" />
            <span>{{ t('superPanel.action.openInTranslator') }}</span>
          </button>
        </div>

        <!-- 欢迎/提示状态（无输入） -->
        <div v-else class="dict-welcome-state">
          <div class="welcome-icon-box">
            <BookOpen :size="48" />
          </div>
          <h2 class="welcome-title">
            {{ t('dictionary.title') }}
          </h2>
          <p class="welcome-desc">
            {{ t('dictionary.searchPlaceholder') }}
          </p>
          <div class="welcome-features-grid">
            <div class="feature-item">
              <Sparkles :size="14" class="text-green" />
              <span>毫秒级离线英文模糊匹配</span>
            </div>
            <div class="feature-item">
              <Languages :size="14" class="text-purple" />
              <span>支持中文反向查询（汉英互查）</span>
            </div>
            <div class="feature-item">
              <Volume2 :size="14" class="text-blue" />
              <span>纯原生即时真人质感发音</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
.dict-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 14px 16px;
  box-sizing: border-box;
  background: transparent;
  user-select: none;
  overflow: hidden;
}

/* 顶部搜索栏 */
.dict-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  flex-shrink: 0;
}

.dict-search-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  background: rgba(0, 0, 0, 0.04);
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 10px;
  padding: 0 12px;
  transition: all 0.2s ease;
}

.dict-search-wrapper:focus-within {
  background: #ffffff;
  border-color: #007aff;
  box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.15);
}

.dict-search-icon {
  color: #86868b;
  margin-right: 8px;
  flex-shrink: 0;
}

.dict-search-input {
  flex: 1;
  height: 36px;
  border: none;
  outline: none;
  background: transparent;
  font-size: 14px;
  color: #1d1d1f;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif;
  user-select: text;
}

.dict-clear-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: none;
  background: rgba(0, 0, 0, 0.08);
  color: #6e6e73;
  cursor: pointer;
  padding: 0;
  transition: all 0.15s;
}

.dict-clear-btn:hover {
  background: rgba(0, 0, 0, 0.15);
  color: #1d1d1f;
}

.dict-mode-badge {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 500;
  padding: 5px 10px;
  border-radius: 16px;
  white-space: nowrap;
  flex-shrink: 0;
  transition: all 0.2s ease;
}

.dict-mode-badge.default {
  color: #10b981;
  background: rgba(16, 185, 129, 0.1);
}

.dict-mode-badge.chinese {
  color: #5856d6;
  background: rgba(88, 86, 214, 0.12);
  font-weight: 600;
}

.dict-mode-badge.matches {
  color: #007aff;
  background: rgba(0, 122, 255, 0.1);
  font-weight: 600;
}

.sparkle-icon {
  color: #10b981;
}

/* 主从分栏布局 */
.dict-split-layout {
  display: flex;
  flex: 1;
  gap: 14px;
  min-height: 0;
}

/* 左侧列表面板 */
.dict-master-panel {
  width: 260px;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.65);
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 12px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

/* 候选词列表 */
.dict-candidate-list {
  display: flex;
  flex-direction: column;
  padding: 6px;
  gap: 4px;
}

.dict-candidate-item {
  display: flex;
  flex-direction: column;
  padding: 8px 10px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.12s ease;
  border: 1px solid transparent;
}

.dict-candidate-item:hover {
  background: rgba(0, 0, 0, 0.04);
}

.dict-candidate-item.is-selected {
  background: #007aff;
  color: #ffffff;
}

.candidate-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}

.candidate-word {
  font-size: 14px;
  font-weight: 600;
  color: inherit;
}

.candidate-phonetic {
  font-size: 11px;
  color: #86868b;
  font-style: italic;
  font-family: 'SF Pro Text', serif;
}

.dict-candidate-item.is-selected .candidate-phonetic {
  color: rgba(255, 255, 255, 0.85);
}

.candidate-def-snippet {
  font-size: 12px;
  color: #6e6e73;
  margin-top: 2px;
}

.dict-candidate-item.is-selected .candidate-def-snippet {
  color: rgba(255, 255, 255, 0.9);
}

/* 侧边栏空结果与提示 */
.dict-no-match-aside,
.dict-empty-aside {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 30px 16px;
  gap: 8px;
  color: #86868b;
  font-size: 12px;
}

/* 侧边栏历史记录 */
.dict-history-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.history-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px 6px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.05);
}

.history-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #6e6e73;
}

.clear-history-btn {
  display: flex;
  align-items: center;
  gap: 3px;
  border: none;
  background: transparent;
  color: #86868b;
  font-size: 11px;
  cursor: pointer;
  padding: 2px 5px;
  border-radius: 4px;
  transition: all 0.15s;
}

.clear-history-btn:hover {
  color: #ff3b30;
  background: rgba(255, 59, 48, 0.08);
}

.history-list {
  display: flex;
  flex-direction: column;
  padding: 6px;
  gap: 2px;
  overflow-y: auto;
}

.history-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 13px;
  color: #1d1d1f;
  cursor: pointer;
  transition: all 0.12s ease;
}

.history-item:hover {
  background: rgba(0, 122, 255, 0.08);
  color: #007aff;
}

.history-text {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-del-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: none;
  background: transparent;
  color: #86868b;
  cursor: pointer;
  padding: 0;
  opacity: 0;
  transition: opacity 0.15s;
}

.history-item:hover .history-del-btn {
  opacity: 1;
}

.history-del-btn:hover {
  background: rgba(0, 0, 0, 0.1);
  color: #1d1d1f;
}

/* 右侧详情面板 */
.dict-detail-panel {
  flex: 1;
  background: rgba(255, 255, 255, 0.85);
  backdrop-filter: blur(20px);
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 12px;
  padding: 16px 20px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.03);
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
}

.dict-detail-content {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.dict-word-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  padding-bottom: 12px;
  margin-bottom: 12px;
  flex-shrink: 0;
}

.dict-word-info {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 8px;
  min-width: 0;
}

.dict-word-text {
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.5px;
  color: #1d1d1f;
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif;
  line-height: 1.2;
}

.dict-phonetic-badge {
  font-size: 13px;
  color: #6e6e73;
  font-style: italic;
  font-family: 'SF Pro Text', serif;
  background: rgba(0, 0, 0, 0.04);
  padding: 2px 8px;
  border-radius: 6px;
  white-space: nowrap;
}

.dict-voice-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  background: rgba(0, 122, 255, 0.08);
  color: #007aff;
  cursor: pointer;
  flex-shrink: 0;
  transition: all 0.15s;
}

.dict-voice-btn:hover {
  background: rgba(0, 122, 255, 0.18);
  transform: scale(1.04);
}

.dict-voice-btn.is-speaking {
  animation: pulse 1s infinite alternate;
  background: #007aff;
  color: #fff;
}

@keyframes pulse {
  0% {
    transform: scale(1);
  }
  100% {
    transform: scale(1.1);
  }
}

.dict-lemma-tip {
  font-size: 12px;
  color: #86868b;
  font-weight: 500;
  white-space: nowrap;
}

.dict-action-btns {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  flex-wrap: nowrap;
}

.dict-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  height: 26px;
  background: rgba(0, 0, 0, 0.04);
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  color: #48484a;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  box-sizing: border-box;
  transition: all 0.15s;
}

.dict-pill-btn span {
  white-space: nowrap;
}

.dict-pill-btn:hover {
  background: rgba(0, 0, 0, 0.08);
  color: #1d1d1f;
}

.text-green {
  color: #34c759;
}
.text-purple {
  color: #8b5cf6;
}
.text-blue {
  color: #007aff;
}

/* 结构化释义滚动区 */
.dict-definitions-scroll {
  flex: 1;
  overflow-y: auto;
  padding-right: 4px;
}

.dict-definitions-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.dict-def-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  line-height: 1.6;
}

.dict-pos-tag {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  color: #5856d6;
  background: rgba(88, 86, 214, 0.1);
  padding: 1px 6px;
  border-radius: 4px;
  font-style: italic;
  flex-shrink: 0;
}

.dict-meaning-text {
  font-size: 14px;
  color: #2c2c2e;
}

/* 独立英美音标芯片 */
.dict-phonetic-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: #6e6e73;
  background: rgba(0, 0, 0, 0.04);
  padding: 3px 8px;
  border-radius: 6px;
}

.chip-lang {
  font-size: 10px;
  font-weight: 700;
  color: #007aff;
  text-transform: uppercase;
}

.chip-text {
  font-style: italic;
  font-family: 'SF Pro Text', serif;
}

.chip-voice-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  border: none;
  background: transparent;
  color: #007aff;
  cursor: pointer;
  padding: 0;
  transition: all 0.12s;
}

.chip-voice-btn:hover {
  background: rgba(0, 122, 255, 0.15);
  transform: scale(1.1);
}

.dict-pill-btn.ai-btn:hover {
  background: rgba(139, 92, 246, 0.1);
  border-color: rgba(139, 92, 246, 0.3);
  color: #8b5cf6;
}

/* 权威例句区域 */
.dict-examples-section {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid rgba(0, 0, 0, 0.05);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.examples-header {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #6e6e73;
}

.examples-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.example-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
  background: rgba(0, 0, 0, 0.02);
  padding: 8px 12px;
  border-radius: 8px;
  border-left: 3px solid #007aff;
}

.example-bullet {
  font-size: 11px;
  font-weight: 600;
  color: #86868b;
  flex-shrink: 0;
}

.example-content {
  font-size: 13px;
  line-height: 1.5;
  color: #3a3a3c;
  margin: 0;
}

/* 未找到结果 */
.dict-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 40px 20px;
  text-align: center;
}

.dict-empty-icon {
  color: #86868b;
  margin-bottom: 12px;
}

.dict-empty-title {
  font-size: 15px;
  font-weight: 600;
  color: #1d1d1f;
  margin: 0 0 4px;
}

.dict-empty-sub {
  font-size: 13px;
  color: #86868b;
  margin: 0 0 16px;
  font-style: italic;
}

.dict-transfer-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  background: #007aff;
  color: #fff;
  border: none;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s;
}

.dict-transfer-btn:hover {
  background: #0062cc;
}

/* 欢迎默认态 */
.dict-welcome-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 30px 20px;
  text-align: center;
}

.welcome-icon-box {
  color: #86868b;
  opacity: 0.6;
  margin-bottom: 12px;
}

.welcome-title {
  font-size: 18px;
  font-weight: 600;
  color: #1d1d1f;
  margin: 0 0 6px;
}

.welcome-desc {
  font-size: 13px;
  color: #86868b;
  margin: 0 0 20px;
}

.welcome-features-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: rgba(0, 0, 0, 0.02);
  padding: 14px 20px;
  border-radius: 10px;
  border: 1px solid rgba(0, 0, 0, 0.04);
}

.feature-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #48484a;
}

.text-muted {
  color: #86868b;
}

/* 数据内容支持文本划选与复制 */
.selectable-text {
  user-select: text !important;
  cursor: text;
}
</style>

<style>
/* 深色主题适配 */
:root.dark .dict-search-wrapper {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.1);
}

:root.dark .dict-search-wrapper:focus-within {
  background: rgba(44, 44, 46, 0.8);
  border-color: #0a84ff;
  box-shadow: 0 0 0 3px rgba(10, 132, 255, 0.25);
}

:root.dark .dict-search-input {
  color: #f5f5f7;
}

:root.dark .dict-clear-btn {
  background: rgba(255, 255, 255, 0.12);
  color: #a1a1a6;
}

:root.dark .dict-clear-btn:hover {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}

:root.dark .dict-mode-badge.default {
  background: rgba(52, 211, 153, 0.18);
  color: #34d399;
}

:root.dark .dict-mode-badge.chinese {
  background: rgba(94, 92, 230, 0.25);
  color: #a39cf4;
}

:root.dark .dict-mode-badge.matches {
  background: rgba(10, 132, 255, 0.25);
  color: #58a6ff;
}

:root.dark .dict-master-panel {
  background: rgba(30, 30, 32, 0.6);
  border-color: rgba(255, 255, 255, 0.08);
}

:root.dark .dict-candidate-item:hover {
  background: rgba(255, 255, 255, 0.06);
}

:root.dark .dict-candidate-item.is-selected {
  background: #0a84ff;
  color: #ffffff;
}

:root.dark .candidate-def-snippet {
  color: #98989d;
}

:root.dark .dict-detail-panel {
  background: rgba(30, 30, 32, 0.75);
  border-color: rgba(255, 255, 255, 0.08);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
}

:root.dark .dict-word-header {
  border-bottom-color: rgba(255, 255, 255, 0.08);
}

:root.dark .dict-word-text {
  color: #f5f5f7;
}

:root.dark .dict-phonetic-badge {
  background: rgba(255, 255, 255, 0.08);
  color: #a1a1a6;
}

:root.dark .dict-voice-btn {
  background: rgba(10, 132, 255, 0.2);
  border-color: rgba(10, 132, 255, 0.3);
  color: #0a84ff;
}

:root.dark .dict-pill-btn {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.1);
  color: #d1d1d6;
}

:root.dark .dict-pill-btn:hover {
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
}

:root.dark .dict-pos-tag {
  background: rgba(94, 92, 230, 0.25);
  color: #a39cf4;
}

:root.dark .dict-meaning-text {
  color: #e5e5ea;
}

:root.dark .history-item {
  color: #f5f5f7;
}

:root.dark .history-item:hover {
  background: rgba(10, 132, 255, 0.15);
  color: #58a6ff;
}

:root.dark .history-panel-header {
  border-bottom-color: rgba(255, 255, 255, 0.06);
}

:root.dark .welcome-title {
  color: #f5f5f7;
}

:root.dark .welcome-features-grid {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(255, 255, 255, 0.06);
}

:root.dark .feature-item {
  color: #d1d1d6;
}

:root.dark .dict-empty-title {
  color: #f5f5f7;
}

:root.dark .dict-phonetic-chip {
  background: rgba(255, 255, 255, 0.08);
  color: #a1a1a6;
}

:root.dark .chip-lang {
  color: #58a6ff;
}

:root.dark .chip-voice-btn {
  color: #58a6ff;
}

:root.dark .dict-examples-section {
  border-top-color: rgba(255, 255, 255, 0.08);
}

:root.dark .examples-header {
  color: #98989d;
}

:root.dark .example-row {
  background: rgba(255, 255, 255, 0.04);
  border-left-color: #0a84ff;
}

:root.dark .example-content {
  color: #d1d1d6;
}
</style>
