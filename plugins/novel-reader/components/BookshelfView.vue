<!-- @author ixxxxoooo -->
<!-- 书架视图 — 微信读书风格：封面生成、阅读进度、置顶排序、拖拽/按钮导入 TXT -->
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
@import './BookshelfView.css';
</style>
