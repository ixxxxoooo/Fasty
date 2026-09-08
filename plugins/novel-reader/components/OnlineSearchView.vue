<!--
 * @author ixxxxoooo
 * 在线书库搜索与下载视图 (OnlineSearchView.vue)
 * 支持全网跨书源检索、热门图书速选、一键加入书架、全本极速离线下载缓存
-->
<script setup lang="ts">
import type { Book, BookSource, SearchBookResult } from '../types';
import { ArrowLeft, BookOpen, Check, Download, Loader2, Plus, Search, Sparkles, X } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { batchDownloadBook, fetchBookDetail, searchBooksAcrossSources } from '../sources/sourceManager';

const props = defineProps<{
  sources: BookSource[]
  existingBooks: Book[]
}>();

const emit = defineEmits<{
  (e: 'back-to-shelf'): void
  (e: 'add-book', book: Book): void
  (e: 'read-book', book: Book): void
}>();

const { t } = useI18n();

const searchKeyword = ref('');
const isSearching = ref(false);
const searchResults = ref<SearchBookResult[]>([]);
const hasSearched = ref(false);
const searchError = ref('');

// 离线下载状态跟踪：bookResultId -> { downloading: boolean, progress: number, total: number, finished: boolean }
const downloadStatus = ref<
  Record<string, { downloading: boolean, progress: number, total: number, finished: boolean }>
>({});
// 添加中状态跟踪
const addingIds = ref<Record<string, boolean>>({});

// 热门推荐搜书标签
const HOT_TAGS = [
  '三体',
  '红楼梦',
  '西游记',
  '水浒传',
  '三国演义',
  '百年孤独',
  '围城',
  '白夜行',
  '凡人修仙传',
  '斗罗大陆',
  '诡秘之主',
];

// 已在书架的书名集合
const existingBookTitles = computed(() => {
  return new Set(props.existingBooks.map(b => b.title.trim().toLowerCase()));
});

function isBookInShelf(title: string): boolean {
  return existingBookTitles.value.has(title.trim().toLowerCase());
}

function getItemKey(item: SearchBookResult): string {
  return `${item.sourceId}_${item.detailUrl}`;
}

// 快速点击热门标签
function handleSelectTag(tag: string) {
  searchKeyword.value = tag;
  handleSearch();
}

// 执行在线搜索
async function handleSearch() {
  const keyword = searchKeyword.value.trim();
  if (!keyword || isSearching.value)
    return;

  isSearching.value = true;
  hasSearched.value = true;
  searchError.value = '';

  try {
    const results = await searchBooksAcrossSources(keyword, props.sources);
    searchResults.value = results;
  }
  catch (err) {
    searchError.value = err instanceof Error ? err.message : String(err);
  }
  finally {
    isSearching.value = false;
  }
}

// 加入书架
async function handleAddToShelf(item: SearchBookResult, andRead = false) {
  const key = getItemKey(item);
  if (addingIds.value[key])
    return;
  addingIds.value[key] = true;

  try {
    const book = await fetchBookDetail(item, props.sources);
    emit('add-book', book);
    if (andRead) {
      emit('read-book', book);
    }
  }
  catch (err) {
    console.error('Failed to add book to shelf:', err);
  }
  finally {
    addingIds.value[key] = false;
  }
}

// 全本离线下载
async function handleBatchDownload(item: SearchBookResult) {
  const key = getItemKey(item);
  const status = downloadStatus.value[key];
  if (status && (status.downloading || status.finished))
    return;

  downloadStatus.value[key] = {
    downloading: true,
    progress: 0,
    total: 0,
    finished: false,
  };

  try {
    // 1. 先确保获取完整目录
    const book = await fetchBookDetail(item, props.sources);
    emit('add-book', book);

    // 2. 批量拉取正文并缓存进 IndexedDB
    await batchDownloadBook(book, (current: number, total: number) => {
      downloadStatus.value[key] = {
        downloading: true,
        progress: current,
        total,
        finished: false,
      };
    });

    downloadStatus.value[key] = {
      downloading: false,
      progress: downloadStatus.value[key].total,
      total: downloadStatus.value[key].total,
      finished: true,
    };
  }
  catch (err) {
    console.error('Batch download failed:', err);
    delete downloadStatus.value[key];
  }
}

// 封面配色
const COVER_GRADIENTS = [
  'linear-gradient(135deg, #1e3c72 0%, #2a5298 100%)',
  'linear-gradient(135deg, #4b134f 0%, #c94b4b 100%)',
  'linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)',
  'linear-gradient(135deg, #373b44 0%, #4286f4 100%)',
  'linear-gradient(135deg, #232526 0%, #414345 100%)',
];

function getCoverBg(title?: string): string {
  const str = title || '';
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return COVER_GRADIENTS[hash % COVER_GRADIENTS.length];
}
</script>

<template>
  <div class="online-search-view">
    <!-- 顶部操作与搜索栏 -->
    <header class="search-header">
      <button class="back-btn" @click="emit('back-to-shelf')">
        <ArrowLeft :size="16" />
        <span>{{ t('novelReader.backToShelf') }}</span>
      </button>

      <!-- 搜索主输入框 -->
      <div class="search-input-box">
        <Search class="search-icon" :size="16" />
        <input
          v-model="searchKeyword"
          type="text"
          :placeholder="t('novelReader.onlineSearchPlaceholder')"
          class="keyword-input"
          @keydown.enter="handleSearch"
        >
        <button v-if="searchKeyword" class="clear-btn" @click="searchKeyword = ''">
          <X :size="14" />
        </button>
      </div>

      <button class="search-submit-btn" :disabled="!searchKeyword.trim() || isSearching" @click="handleSearch">
        <Loader2 v-if="isSearching" :size="14" class="spinning" />
        <span v-else>{{ t('common.search') }}</span>
      </button>
    </header>

    <!-- 主体区域 -->
    <main class="search-main">
      <!-- 热门标签推荐（未搜索或输入为空时呈现） -->
      <div v-if="!hasSearched && !isSearching" class="hot-tags-section">
        <div class="hot-title">
          <Sparkles :size="15" class="hot-icon" />
          <span>{{ t('novelReader.hotRecommendations') }}</span>
        </div>
        <div class="tags-wrap">
          <button v-for="tag in HOT_TAGS" :key="tag" class="tag-chip" @click="handleSelectTag(tag)">
            {{ tag }}
          </button>
        </div>
      </div>

      <!-- 加载中 -->
      <div v-else-if="isSearching" class="loading-state">
        <Loader2 :size="32" class="spinning loading-icon" />
        <p class="loading-text">
          {{ t('novelReader.searchingSources') }}
        </p>
      </div>

      <!-- 搜索结果为空 -->
      <div v-else-if="hasSearched && searchResults.length === 0" class="empty-state">
        <BookOpen :size="48" class="empty-icon" />
        <p class="empty-text">
          {{ t('novelReader.noOnlineResult') }}
        </p>
        <p class="empty-hint">
          {{ t('novelReader.tryDifferentKeyword') }}
        </p>
      </div>

      <!-- 搜索结果列表 -->
      <div v-else class="results-list">
        <div v-for="item in searchResults" :key="getItemKey(item)" class="result-card">
          <!-- 封面缩略 -->
          <div class="result-cover" :style="{ background: getCoverBg(item.title) }">
            <span class="cover-text">{{ item.title }}</span>
          </div>

          <!-- 图书详情 -->
          <div class="result-details">
            <div class="result-title-row">
              <h3 class="result-title">
                {{ item.title }}
              </h3>
              <span class="source-tag">{{ item.sourceName || item.sourceId }}</span>
            </div>

            <div class="result-meta">
              <span class="result-author">{{ item.author || t('novelReader.unknownAuthor') }}</span>
              <span v-if="item.category" class="meta-dot">·</span>
              <span v-if="item.category" class="result-category">{{ item.category }}</span>
              <span v-if="item.latestChapter" class="meta-dot">·</span>
              <span v-if="item.latestChapter" class="latest-chapter" :title="item.latestChapter">
                {{ t('novelReader.latest') }}: {{ item.latestChapter }}
              </span>
            </div>

            <p class="result-intro" :title="item.description">
              {{ item.description || t('novelReader.noIntro') }}
            </p>
          </div>

          <!-- 操作按钮组 -->
          <div class="result-actions">
            <!-- 离线下载按钮 -->
            <button
              v-if="!downloadStatus[getItemKey(item)]?.finished"
              class="action-pill-btn download-btn"
              :disabled="downloadStatus[getItemKey(item)]?.downloading"
              @click="handleBatchDownload(item)"
            >
              <Loader2 v-if="downloadStatus[getItemKey(item)]?.downloading" :size="13" class="spinning" />
              <Download v-else :size="13" />
              <span v-if="downloadStatus[getItemKey(item)]?.downloading">
                {{
                  downloadStatus[getItemKey(item)]?.total
                    ? Math.round(
                      (downloadStatus[getItemKey(item)]!.progress / downloadStatus[getItemKey(item)]!.total) * 100,
                    )
                    : 0
                }}%
              </span>
              <span v-else>{{ t('novelReader.offlineDownload') }}</span>
            </button>
            <span v-else class="downloaded-badge">
              <Check :size="13" />
              <span>{{ t('novelReader.offlineReady') }}</span>
            </span>

            <!-- 加入书架按钮 -->
            <button
              v-if="!isBookInShelf(item.title)"
              class="action-pill-btn add-shelf-btn"
              :disabled="addingIds[getItemKey(item)]"
              @click="handleAddToShelf(item)"
            >
              <Loader2 v-if="addingIds[getItemKey(item)]" :size="13" class="spinning" />
              <Plus v-else :size="13" />
              <span>{{ t('novelReader.addToShelf') }}</span>
            </button>
            <span v-else class="in-shelf-badge">
              <Check :size="13" />
              <span>{{ t('novelReader.alreadyInShelf') }}</span>
            </span>

            <!-- 试读/立即阅读 -->
            <button class="action-pill-btn read-now-btn" @click="handleAddToShelf(item, true)">
              <BookOpen :size="13" />
              <span>{{ t('novelReader.readNow') }}</span>
            </button>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.online-search-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: var(--color-bg-primary, #fbfbfd);
  user-select: none;
  overflow: hidden;
}

/* 顶部搜索栏 */
.search-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--color-border-subtle, rgba(0, 0, 0, 0.06));
  background: var(--color-bg-surface, rgba(255, 255, 255, 0.8));
  backdrop-filter: blur(12px);
  z-index: 10;
}

.back-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  background: none;
  border: none;
  color: var(--color-text-secondary, #86868b);
  font-size: 13px;
  cursor: pointer;
  padding: 6px 8px;
  border-radius: 6px;
  transition: all 0.15s ease;
}

.back-btn:hover {
  color: var(--color-text-primary, #1d1d1f);
  background: var(--color-bg-tertiary, rgba(0, 0, 0, 0.05));
}

.search-input-box {
  display: flex;
  align-items: center;
  background: var(--color-bg-tertiary, rgba(0, 0, 0, 0.04));
  border-radius: 20px;
  padding: 6px 14px;
  gap: 8px;
  flex: 1;
  border: 1px solid transparent;
  transition: all 0.2s ease;
}

.search-input-box:focus-within {
  background: var(--color-bg-primary, #ffffff);
  border-color: var(--color-accent, #3b82f6);
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15);
}

.search-icon {
  color: var(--color-text-secondary, #86868b);
}

.keyword-input {
  border: none;
  background: transparent;
  outline: none;
  font-size: 13px;
  color: var(--color-text-primary, #1d1d1f);
  width: 100%;
}

.clear-btn {
  background: none;
  border: none;
  color: var(--color-text-secondary, #86868b);
  cursor: pointer;
  padding: 2px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.search-submit-btn {
  padding: 6px 18px;
  background: var(--color-accent, #3b82f6);
  color: #ffffff;
  border: none;
  border-radius: 20px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 64px;
  height: 32px;
}

.search-submit-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* 主内容区 */
.search-main {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
}

/* 热门标签推荐 */
.hot-tags-section {
  max-width: 680px;
  margin: 32px auto 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.hot-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-secondary, #86868b);
}

.hot-icon {
  color: #eab308;
}

.tags-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.tag-chip {
  background: var(--color-bg-secondary, #f0f0f2);
  border: 1px solid var(--color-border-subtle, rgba(0, 0, 0, 0.05));
  padding: 6px 14px;
  border-radius: 16px;
  font-size: 13px;
  color: var(--color-text-primary, #1d1d1f);
  cursor: pointer;
  transition: all 0.15s ease;
}

.tag-chip:hover {
  background: var(--color-bg-primary, #ffffff);
  border-color: var(--color-accent, #3b82f6);
  color: var(--color-accent, #3b82f6);
  transform: translateY(-1px);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.06);
}

/* 状态展示 */
.loading-state,
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding-top: 80px;
  gap: 12px;
}

.loading-icon,
.empty-icon {
  color: var(--color-text-secondary, #86868b);
  opacity: 0.7;
}

.loading-text,
.empty-text {
  font-size: 14px;
  color: var(--color-text-primary, #1d1d1f);
  margin: 0;
}

.empty-hint {
  font-size: 12px;
  color: var(--color-text-secondary, #86868b);
  margin: 0;
}

/* 结果卡片列表 */
.results-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 820px;
  margin: 0 auto;
}

.result-card {
  display: flex;
  align-items: center;
  gap: 16px;
  background: var(--color-bg-surface, #ffffff);
  border: 1px solid var(--color-border-subtle, rgba(0, 0, 0, 0.06));
  border-radius: 12px;
  padding: 14px 16px;
  transition: all 0.18s ease;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
}

.result-card:hover {
  border-color: rgba(59, 130, 246, 0.3);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
}

/* 封面缩略 */
.result-cover {
  width: 54px;
  height: 72px;
  border-radius: 6px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
}

.cover-text {
  font-family: 'Songti SC', 'Noto Serif SC', serif;
  font-size: 10px;
  font-weight: 600;
  color: #ffffff;
  text-align: center;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* 详情 */
.result-details {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.result-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.result-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-primary, #1d1d1f);
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.source-tag {
  font-size: 10px;
  color: var(--color-accent, #3b82f6);
  background: rgba(59, 130, 246, 0.1);
  padding: 1px 6px;
  border-radius: 4px;
}

.result-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--color-text-secondary, #86868b);
}

.result-author {
  color: var(--color-text-primary, #1d1d1f);
}

.meta-dot {
  opacity: 0.5;
}

.latest-chapter {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 200px;
}

.result-intro {
  font-size: 12px;
  color: var(--color-text-secondary, #86868b);
  margin: 2px 0 0;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  user-select: text;
}

/* 操作按钮 */
.result-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.action-pill-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  border-radius: 16px;
  font-size: 12px;
  font-weight: 500;
  border: 1px solid var(--color-border-subtle, rgba(0, 0, 0, 0.1));
  cursor: pointer;
  transition: all 0.15s ease;
}

.download-btn {
  background: var(--color-bg-tertiary, #f0f0f2);
  color: var(--color-text-primary, #1d1d1f);
}

.download-btn:hover:not(:disabled) {
  background: var(--color-bg-secondary, #e4e4e7);
}

.add-shelf-btn {
  background: rgba(59, 130, 246, 0.08);
  border-color: rgba(59, 130, 246, 0.2);
  color: var(--color-accent, #3b82f6);
}

.add-shelf-btn:hover:not(:disabled) {
  background: rgba(59, 130, 246, 0.15);
}

.read-now-btn {
  background: var(--color-accent, #3b82f6);
  border-color: var(--color-accent, #3b82f6);
  color: #ffffff;
}

.read-now-btn:hover {
  filter: brightness(1.08);
}

.downloaded-badge,
.in-shelf-badge {
  display: flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  color: #10b981;
  padding: 4px 8px;
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
