<!--
 * @author ixxxxoooo
 * 书架视图组件 (BookshelfView.vue)
 * 微信读书风格书架：书籍封面生成、阅读进度直观呈现、置顶与排序、拖拽/按钮导入 TXT
-->
<script setup lang="ts">
import type { Book } from '../types';
import { BookOpen, Compass, Pin, PinOff, Plus, Search, Trash2, UploadCloud, X } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{
  books: Book[]
  isLoading?: boolean
}>();

const emit = defineEmits<{
  (e: 'open-book', book: Book): void
  (e: 'toggle-pin', bookId: string): void
  (e: 'delete-book', bookId: string): void
  (e: 'import-files', files: File[]): void
  (e: 'switch-to-search'): void
}>();

const { t } = useI18n();

const searchQuery = ref('');
const isDraggingOver = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

// 过滤并按置顶与更新时间排序
const filteredBooks = computed(() => {
  let list = [...props.books];
  const q = searchQuery.value.trim().toLowerCase();
  if (q) {
    list = list.filter(b => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q));
  }
  // 置顶优先，其次按最后阅读时间或添加时间降序
  list.sort((a, b) => {
    if (a.isPinned !== b.isPinned) {
      return a.isPinned ? -1 : 1;
    }
    const timeA = a.lastReadTime || a.createTime || a.addedTime || 0;
    const timeB = b.lastReadTime || b.createTime || b.addedTime || 0;
    return timeB - timeA;
  });
  return list;
});

// 根据书名哈希生成优雅的封面渐变色（微信读书经典配色风格）
const COVER_GRADIENTS = [
  'linear-gradient(135deg, #2b3a4a 0%, #1a2530 100%)', // 黛蓝
  'linear-gradient(135deg, #44372c 0%, #2e241c 100%)', // 栗褐
  'linear-gradient(135deg, #2d382e 0%, #1e261f 100%)', // 竹青
  'linear-gradient(135deg, #432a2a 0%, #2c1b1b 100%)', // 胭脂墨
  'linear-gradient(135deg, #32353b 0%, #212327 100%)', // 墨黑
  'linear-gradient(135deg, #25383c 0%, #162426 100%)', // 苍墨
  'linear-gradient(135deg, #3c2f42 0%, #251c2a 100%)', // 紫檀
];

function getCoverGradient(title?: string): string {
  const str = title || '';
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return COVER_GRADIENTS[hash % COVER_GRADIENTS.length];
}

function handleTriggerFileInput() {
  fileInputRef.value?.click();
}

function handleFileInputChange(e: Event) {
  const target = e.target as HTMLInputElement;
  if (target.files && target.files.length > 0) {
    const files = Array.from(target.files);
    emit('import-files', files);
    target.value = '';
  }
}

function handleDragOver(e: DragEvent) {
  e.preventDefault();
  isDraggingOver.value = true;
}

function handleDragLeave(e: DragEvent) {
  e.preventDefault();
  isDraggingOver.value = false;
}

function handleDrop(e: DragEvent) {
  e.preventDefault();
  isDraggingOver.value = false;
  if (e.dataTransfer && e.dataTransfer.files.length > 0) {
    const files = Array.from(e.dataTransfer.files).filter(f => f.name.toLowerCase().endsWith('.txt'));
    if (files.length > 0) {
      emit('import-files', files);
    }
  }
}

function formatProgress(book: Book): string {
  if (!book.totalChapters || book.totalChapters === 0)
    return '0%';
  if (book.currentChapterIndex === 0 && book.scrollProgress === 0)
    return t('novelReader.unread');
  const percent = Math.min(100, Math.round(((book.currentChapterIndex + 1) / book.totalChapters) * 100));
  return `${percent}%`;
}
</script>

<template>
  <div class="bookshelf-view" @dragover="handleDragOver" @dragleave="handleDragLeave" @drop="handleDrop">
    <!-- 隐藏文件输入控件 -->
    <input ref="fileInputRef" type="file" accept=".txt" multiple class="hidden" @change="handleFileInputChange">

    <!-- 顶部操作条 -->
    <header class="shelf-header">
      <div class="shelf-title-wrap">
        <h2 class="shelf-title">
          {{ t('novelReader.bookshelf') }}
          <span v-if="books.length > 0" class="book-count">({{ books.length }})</span>
        </h2>
      </div>

      <!-- 搜索框 -->
      <div class="search-bar">
        <Search class="search-icon" :size="14" />
        <input
          v-model="searchQuery"
          type="text"
          :placeholder="t('novelReader.searchShelfPlaceholder')"
          class="search-input"
        >
        <button v-if="searchQuery" class="clear-btn" @click="searchQuery = ''">
          <X :size="12" />
        </button>
      </div>

      <!-- 快捷操作按钮 -->
      <div class="shelf-actions">
        <button
          class="action-btn btn-secondary"
          :title="t('novelReader.importTxtHint')"
          @click="handleTriggerFileInput"
        >
          <Plus :size="15" />
          <span>{{ t('novelReader.importTxt') }}</span>
        </button>
        <button
          class="action-btn btn-primary"
          :title="t('novelReader.onlineSearchHint')"
          @click="emit('switch-to-search')"
        >
          <Compass :size="15" />
          <span>{{ t('novelReader.discoverOnline') }}</span>
        </button>
      </div>
    </header>

    <!-- 拖拽提示层 -->
    <div v-if="isDraggingOver" class="drag-overlay">
      <div class="drag-box">
        <UploadCloud :size="40" class="drag-icon" />
        <p class="drag-text">
          {{ t('novelReader.dropToImport') }}
        </p>
      </div>
    </div>

    <!-- 内容区域 -->
    <main class="shelf-content">
      <!-- 空状态 -->
      <div v-if="filteredBooks.length === 0" class="empty-state">
        <div class="empty-icon-wrap">
          <BookOpen :size="48" class="empty-icon" />
        </div>
        <p class="empty-text">
          {{ searchQuery ? t('novelReader.noSearchResult') : t('novelReader.shelfEmpty') }}
        </p>
        <div v-if="!searchQuery" class="empty-actions">
          <button class="action-btn btn-secondary" @click="handleTriggerFileInput">
            <Plus :size="15" />
            <span>{{ t('novelReader.importTxt') }}</span>
          </button>
          <button class="action-btn btn-primary" @click="emit('switch-to-search')">
            <Compass :size="15" />
            <span>{{ t('novelReader.discoverOnline') }}</span>
          </button>
        </div>
      </div>

      <!-- 书籍卡片网格 -->
      <div v-else class="book-grid">
        <div v-for="book in filteredBooks" :key="book.id" class="book-card" @click="emit('open-book', book)">
          <!-- 书籍封面 -->
          <div class="book-cover" :style="{ background: getCoverGradient(book.title) }">
            <!-- 书脊折痕仿真阴影 -->
            <div class="spine-line" />

            <!-- 置顶徽章 -->
            <div v-if="book.isPinned" class="pin-badge" :title="t('novelReader.pinned')">
              <Pin :size="10" />
            </div>

            <!-- 书籍信息排版 -->
            <div class="cover-content">
              <span class="cover-title">{{ book.title }}</span>
              <span class="cover-author">{{ book.author || t('novelReader.unknownAuthor') }}</span>
            </div>

            <!-- 悬浮操作菜单 -->
            <div class="card-hover-actions" @click.stop>
              <button
                class="hover-icon-btn"
                :title="book.isPinned ? t('novelReader.unpin') : t('novelReader.pin')"
                @click.stop="emit('toggle-pin', book.id)"
              >
                <PinOff v-if="book.isPinned" :size="13" />
                <Pin v-else :size="13" />
              </button>
              <button
                class="hover-icon-btn danger"
                :title="t('novelReader.deleteBook')"
                @click.stop="emit('delete-book', book.id)"
              >
                <Trash2 :size="13" />
              </button>
            </div>

            <!-- 来源微标 -->
            <div class="source-badge">
              {{ book.sourceType === 'online' ? t('novelReader.sourceOnline') : t('novelReader.sourceLocal') }}
            </div>
          </div>

          <!-- 卡片下方元信息 -->
          <div class="book-info">
            <h4 class="book-title" :title="book.title">
              {{ book.title }}
            </h4>
            <div class="book-progress-wrap">
              <span class="progress-text">{{ formatProgress(book) }}</span>
              <span class="chapter-count">{{ book.totalChapters }}{{ t('novelReader.chapterUnit') }}</span>
            </div>
            <!-- 微细进度条 -->
            <div class="progress-bar-track">
              <div
                class="progress-bar-fill"
                :style="{
                  width: `${Math.min(100, Math.round(((book.currentChapterIndex + 1) / (book.totalChapters || 1)) * 100))}%`,
                }"
              />
            </div>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

<style scoped>
.bookshelf-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  position: relative;
  background-color: var(--color-bg-primary, #fbfbfd);
  user-select: none;
  overflow: hidden;
}

.hidden {
  display: none;
}

/* 顶部操作条 */
.shelf-header {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 24px;
  border-bottom: 1px solid var(--color-border-subtle, rgba(0, 0, 0, 0.06));
  background: var(--color-bg-surface, rgba(255, 255, 255, 0.8));
  backdrop-filter: blur(12px);
  z-index: 10;
}

.shelf-title-wrap {
  display: flex;
  align-items: center;
}

.shelf-title {
  font-size: 17px;
  font-weight: 600;
  color: var(--color-text-primary, #1d1d1f);
  margin: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  letter-spacing: -0.2px;
}

.book-count {
  font-size: 13px;
  font-weight: 400;
  color: var(--color-text-secondary, #86868b);
}

/* 微信读书风格搜索栏 */
.search-bar {
  display: flex;
  align-items: center;
  background: var(--color-bg-tertiary, rgba(0, 0, 0, 0.04));
  border-radius: 20px;
  padding: 4px 12px;
  gap: 6px;
  flex: 1;
  max-width: 260px;
  border: 1px solid transparent;
  transition: all 0.2s ease;
}

.search-bar:focus-within {
  background: var(--color-bg-primary, #ffffff);
  border-color: var(--color-accent, #3b82f6);
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15);
}

.search-icon {
  color: var(--color-text-secondary, #86868b);
  flex-shrink: 0;
}

.search-input {
  border: none;
  background: transparent;
  outline: none;
  font-size: 12px;
  color: var(--color-text-primary, #1d1d1f);
  width: 100%;
}

.clear-btn {
  background: none;
  border: none;
  color: var(--color-text-secondary, #86868b);
  cursor: pointer;
  padding: 2px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* 操作按钮 */
.shelf-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.action-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.18s ease;
  border: 1px solid transparent;
}

.btn-secondary {
  background: var(--color-bg-secondary, #f0f0f2);
  color: var(--color-text-primary, #1d1d1f);
}

.btn-secondary:hover {
  background: var(--color-bg-tertiary, #e4e4e7);
}

.btn-primary {
  background: var(--color-accent, #3b82f6);
  color: #ffffff;
}

.btn-primary:hover {
  filter: brightness(1.08);
}

/* 拖拽蒙层 */
.drag-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(59, 130, 246, 0.08);
  border: 2px dashed var(--color-accent, #3b82f6);
  backdrop-filter: blur(4px);
  z-index: 99;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.drag-box {
  background: var(--color-bg-primary, #ffffff);
  padding: 28px 48px;
  border-radius: 16px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.12);
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.drag-icon {
  color: var(--color-accent, #3b82f6);
}

.drag-text {
  font-size: 15px;
  font-weight: 500;
  color: var(--color-text-primary, #1d1d1f);
  margin: 0;
}

/* 主内容 */
.shelf-content {
  flex: 1;
  overflow-y: auto;
  padding: 24px;
}

/* 空状态 */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 280px;
  gap: 16px;
}

.empty-icon-wrap {
  width: 80px;
  height: 80px;
  border-radius: 20px;
  background: var(--color-bg-tertiary, rgba(0, 0, 0, 0.04));
  display: flex;
  align-items: center;
  justify-content: center;
}

.empty-icon {
  color: var(--color-text-secondary, #86868b);
  opacity: 0.6;
}

.empty-text {
  font-size: 14px;
  color: var(--color-text-secondary, #86868b);
  margin: 0;
}

.empty-actions {
  display: flex;
  gap: 12px;
  margin-top: 8px;
}

/* 书籍网格布局 */
.book-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
  gap: 24px 20px;
}

.book-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  cursor: pointer;
  position: relative;
  transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.book-card:hover {
  transform: translateY(-4px);
}

/* 精致书皮封面 */
.book-cover {
  position: relative;
  aspect-ratio: 3 / 4.2;
  border-radius: 8px 10px 10px 8px;
  box-shadow:
    0 8px 18px rgba(0, 0, 0, 0.16),
    0 2px 4px rgba(0, 0, 0, 0.08);
  overflow: hidden;
  padding: 14px 10px 12px 14px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  transition: box-shadow 0.2s ease;
}

.book-card:hover .book-cover {
  box-shadow:
    0 14px 26px rgba(0, 0, 0, 0.22),
    0 4px 8px rgba(0, 0, 0, 0.12);
}

/* 微信读书风格书脊压痕线 */
.spine-line {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 4px;
  width: 2px;
  background: rgba(255, 255, 255, 0.15);
  box-shadow: 1px 0 2px rgba(0, 0, 0, 0.35);
  pointer-events: none;
}

/* 置顶标记 */
.pin-badge {
  position: absolute;
  top: 6px;
  left: 10px;
  background: rgba(234, 179, 8, 0.9);
  color: #ffffff;
  padding: 3px 5px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
}

/* 封面正文排版 */
.cover-content {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
  padding-left: 2px;
}

.cover-title {
  font-family:
    'Songti SC',
    'Noto Serif SC',
    serif,
    -apple-system;
  font-size: 13px;
  font-weight: 700;
  color: #ffffff;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
}

.cover-author {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.7);
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-shadow: 0 1px 1px rgba(0, 0, 0, 0.3);
}

/* 来源小徽标 */
.source-badge {
  align-self: flex-start;
  font-size: 9px;
  color: rgba(255, 255, 255, 0.75);
  background: rgba(0, 0, 0, 0.25);
  padding: 2px 6px;
  border-radius: 4px;
  backdrop-filter: blur(4px);
}

/* 悬浮操作栏 */
.card-hover-actions {
  position: absolute;
  top: 6px;
  right: 6px;
  display: flex;
  gap: 4px;
  opacity: 0;
  transform: scale(0.9);
  transition: all 0.15s ease;
}

.book-card:hover .card-hover-actions {
  opacity: 1;
  transform: scale(1);
}

.hover-icon-btn {
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(8px);
  border: none;
  color: #ffffff;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.hover-icon-btn:hover {
  background: rgba(0, 0, 0, 0.85);
  transform: scale(1.08);
}

.hover-icon-btn.danger:hover {
  background: rgba(239, 68, 68, 0.85);
}

/* 书籍信息 */
.book-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 0 2px;
}

.book-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary, #1d1d1f);
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.4;
}

.book-progress-wrap {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  color: var(--color-text-secondary, #86868b);
}

.progress-text {
  color: var(--color-accent, #3b82f6);
  font-weight: 500;
}

.chapter-count {
  opacity: 0.8;
}

/* 微细进度条 */
.progress-bar-track {
  width: 100%;
  height: 3px;
  background: var(--color-bg-tertiary, rgba(0, 0, 0, 0.08));
  border-radius: 2px;
  overflow: hidden;
  margin-top: 2px;
}

.progress-bar-fill {
  height: 100%;
  background: var(--color-accent, #3b82f6);
  border-radius: 2px;
  transition: width 0.3s ease;
}
</style>
