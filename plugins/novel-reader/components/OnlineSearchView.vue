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
import { logger } from '@/utils/logger';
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
  catch (err: unknown) {
    logger.warn('novel-reader', '在线搜索失败', err);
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
    logger.error('novel-reader', '加入书架失败', err);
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
    logger.error('novel-reader', '批量下载失败', err);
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
@import './OnlineSearchView.css';
</style>
