<!--
 * @author ixxxxoooo
 * 小说阅读插件主入口 (NovelReader.vue)
 * 微信读书风格沉浸式体验：书架管理、在线书源搜索、TXT 本地极速分章导入与纯净阅读
 * 完整支持窗口分离状态无缝保持与全量阅读记录持久化
-->
<script setup lang="ts">
import type { Book, ReaderSettings } from './types';
import { inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { STORAGE_SAVE_DEBOUNCE_MS } from '@/utils/constants';
import { logger } from '@/utils/logger';
import BookshelfView from './components/BookshelfView.vue';
import OnlineSearchView from './components/OnlineSearchView.vue';
import ReaderView from './components/ReaderView.vue';
import { decodeTxtFile, extractBookMetaFromFilename, parseTxtContent } from './parser/txtParser';
import { BUILTIN_SOURCES } from './sources/builtinSources';
import { saveChapterContent } from './storage/chapterDb';
import { DEFAULT_READER_SETTINGS } from './types';

const { t } = useI18n();

/** 插件持久化共享数据 */
// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器，字段由插件自行定义
const pluginData = inject<Record<string, any>>('pluginData', {});

/** 视图状态：bookshelf (书架), search (在线搜索), reader (沉浸阅读) */
const currentView = ref<'bookshelf' | 'search' | 'reader'>(
  pluginData.activeView === 'reader' || pluginData.activeView === 'search' ? pluginData.activeView : 'bookshelf',
);

/** 书籍列表 */
const books = ref<Book[]>(Array.isArray(pluginData.books) ? pluginData.books : []);

/** 阅读器个性化配置 */
const settings = ref<ReaderSettings>({
  ...DEFAULT_READER_SETTINGS,
  ...(pluginData.settings || {}),
});

/** 当前正在阅读的书籍 */
const currentBook = ref<Book | null>(null);

/** 初始化恢复正在阅读的小说（分离窗口或重新打开时状态无缝还原） */
onMounted(() => {
  if (pluginData.activeBookId) {
    const found = books.value.find(b => b.id === pluginData.activeBookId);
    if (found) {
      currentBook.value = found;
      currentView.value = 'reader';
      return;
    }
  }

  // 若无阅读中图书，且标记在阅读状态，则回退书架
  if (currentView.value === 'reader' && !currentBook.value) {
    currentView.value = 'bookshelf';
    pluginData.activeView = 'bookshelf';
    pluginData.activeBookId = null;
  }
});

/** 数据自动同步到 pluginData (由 Fast SQLite 桥接持久化) */
let booksSaveTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  books,
  (newBooks) => {
    clearTimeout(booksSaveTimer);
    booksSaveTimer = setTimeout(() => {
      // 过滤掉大文本内容，元数据轻量存储
      pluginData.books = newBooks.map(b => ({
        ...b,
        chapters: b.chapters.map(c => ({
          id: c.id,
          title: c.title,
          wordCount: c.wordCount,
          cached: c.cached,
          url: c.url,
        })),
      }));
    }, STORAGE_SAVE_DEBOUNCE_MS);
  },
  { deep: true },
);

let settingsSaveTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  settings,
  (newSettings) => {
    clearTimeout(settingsSaveTimer);
    settingsSaveTimer = setTimeout(() => {
      pluginData.settings = JSON.parse(JSON.stringify(newSettings));
    }, STORAGE_SAVE_DEBOUNCE_MS);
  },
  { deep: true },
);

onUnmounted(() => {
  clearTimeout(booksSaveTimer);
  clearTimeout(settingsSaveTimer);
});

/** 打开书籍阅读 */
function handleOpenBook(book: Book) {
  currentBook.value = book;
  currentView.value = 'reader';
  pluginData.activeBookId = book.id;
  pluginData.activeView = 'reader';
}

/** 退出阅读返回书架 */
function handleBackToShelf() {
  currentBook.value = null;
  currentView.value = 'bookshelf';
  pluginData.activeBookId = null;
  pluginData.activeView = 'bookshelf';
}

/** 切换到在线搜书 */
function handleSwitchToSearch() {
  currentView.value = 'search';
  pluginData.activeView = 'search';
}

/** 置顶/取消置顶 */
function handleTogglePin(bookId: string) {
  const target = books.value.find(b => b.id === bookId);
  if (target) {
    target.isPinned = !target.isPinned;
  }
}

/** 删除书籍 */
function handleDeleteBook(bookId: string) {
  books.value = books.value.filter(b => b.id !== bookId);
  if (currentBook.value?.id === bookId) {
    handleBackToShelf();
  }
}

/** 在线添加书籍 */
function handleAddBook(book: Book) {
  const existingIdx = books.value.findIndex(b => b.id === book.id || b.title === book.title);
  if (existingIdx >= 0) {
    books.value[existingIdx] = book;
  }
  else {
    books.value.unshift(book);
  }
}

/** 导入本地 TXT 文件 */
async function handleImportFiles(files: File[]) {
  for (const file of files) {
    try {
      // 按文件实际编码解码（UTF-8 / UTF-16 / GBK / GB2312 / GB18030 等），避免乱码
      const { text } = await decodeTxtFile(file);
      const meta = extractBookMetaFromFilename(file.name);
      const parseResult = parseTxtContent(text);

      const bookId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      // 将各个章节内容写入 IndexedDB 缓存
      for (const item of parseResult.chapterContents) {
        await saveChapterContent(bookId, item.index, item.content);
      }

      const newBook: Book = {
        id: bookId,
        title: meta.title,
        author: meta.author || t('novelReader.unknownAuthor'),
        totalChapters: parseResult.chapters.length,
        chapters: parseResult.chapters,
        currentChapterIndex: 0,
        currentProgressPercent: 0,
        scrollProgress: 0,
        createTime: Date.now(),
        addedTime: Date.now(),
        lastReadTime: Date.now(),
        sourceType: 'local',
      };

      books.value.unshift(newBook);
    }
    catch (err) {
      logger.error('novel-reader', '导入 TXT 文件失败', file.name, err);
    }
  }
}

/** 更新阅读进度 */
function handleUpdateProgress(chapterIndex: number, percent: number) {
  if (!currentBook.value)
    return;
  currentBook.value.currentChapterIndex = chapterIndex;
  currentBook.value.currentProgressPercent = percent;
  currentBook.value.scrollProgress = percent;
  currentBook.value.lastReadTime = Date.now();

  const target = books.value.find(b => b.id === currentBook.value?.id);
  if (target) {
    target.currentChapterIndex = chapterIndex;
    target.currentProgressPercent = percent;
    target.scrollProgress = percent;
    target.lastReadTime = Date.now();
  }

  // 保证正在阅读的书籍 ID 在 pluginData 中保持活跃
  pluginData.activeBookId = currentBook.value.id;
  pluginData.activeView = 'reader';
}

/** 更新设置偏好 */
function handleUpdateSettings(newSettings: Partial<ReaderSettings>) {
  settings.value = { ...settings.value, ...newSettings };
}
</script>

<template>
  <div class="fasty-novel-reader-root">
    <!-- 书架视图 -->
    <BookshelfView
      v-if="currentView === 'bookshelf'"
      :books="books"
      @open-book="handleOpenBook"
      @toggle-pin="handleTogglePin"
      @delete-book="handleDeleteBook"
      @import-files="handleImportFiles"
      @switch-to-search="handleSwitchToSearch"
    />

    <!-- 在线搜索视图 -->
    <OnlineSearchView
      v-else-if="currentView === 'search'"
      :sources="BUILTIN_SOURCES"
      :existing-books="books"
      @back-to-shelf="handleBackToShelf"
      @add-book="handleAddBook"
      @read-book="
        (book) => {
          handleAddBook(book);
          handleOpenBook(book);
        }
      "
    />

    <!-- 沉浸式阅读器视图 -->
    <ReaderView
      v-else-if="currentView === 'reader' && currentBook"
      :book="currentBook"
      :settings="settings"
      @back="handleBackToShelf"
      @update-progress="handleUpdateProgress"
      @update-settings="handleUpdateSettings"
    />
  </div>
</template>

<style scoped>
.fasty-novel-reader-root {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  background-color: var(--color-bg-primary, #fbfbfd);
  overflow: hidden;
  position: relative;
}
</style>
