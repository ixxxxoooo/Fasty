<!--
 * @author ixxxxoooo
 * 微信读书风格沉浸式小说阅读器主视图 (ReaderView.vue)
 * 支持窗口自适应弹性排版、标题栏智能自动隐藏（通顶沉浸）、5 大主题与 3 大中文字体族
-->
<script setup lang="ts">
import type { Book, ReaderSettings } from '../types';
import { ArrowLeft, ChevronLeft, ChevronRight, List, Pin, PinOff, SlidersHorizontal } from 'lucide-vue-next';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fetchOnlineChapter } from '../sources/sourceManager';
import { getChapterContent, saveChapterContent } from '../storage/chapterDb';
import ReaderSettingsModal from './ReaderSettingsModal.vue';
import TocDrawer from './TocDrawer.vue';

const props = defineProps<{
  book: Book
  settings: ReaderSettings
}>();

const emit = defineEmits<{
  (e: 'back'): void
  (e: 'updateProgress', chapterIndex: number, percent: number): void
  (e: 'updateSettings', newSettings: Partial<ReaderSettings>): void
}>();

const { t } = useI18n();

/** 当前章节索引 */
const currentChapterIndex = ref(props.book.currentChapterIndex || 0);
/** 当前章节文本内容 */
const chapterContent = ref('');
/** 加载状态 */
const isLoading = ref(true);
/** 控制栏显隐（标题栏与底部信息栏） */
const showControls = ref(true);
/** 鼠标是否停留在标题栏上 */
const isHoveringHeader = ref(false);
/** 目录抽屉显隐 */
const showToc = ref(false);
/** 设置面板显隐 */
const showSettings = ref(false);
/** 当前时间显示（HH:mm） */
const currentTime = ref('');
/** 阅读容器 DOM 引用 */
const scrollContainerRef = ref<HTMLElement | null>(null);

let timerClock: ReturnType<typeof setInterval> | null = null;
let autoHideTimer: ReturnType<typeof setTimeout> | null = null;
let lastScrollTop = 0;

/** 当前章节对象 */
const currentChapter = computed(() => {
  return (
    props.book.chapters[currentChapterIndex.value] || {
      id: currentChapterIndex.value,
      title: `第 ${currentChapterIndex.value + 1} 章`,
    }
  );
});

/** 当前书籍总章节数 */
const totalChapters = computed(() => props.book.chapters.length || 1);

/** 进度百分比估算 */
const progressPercent = computed(() => {
  if (totalChapters.value <= 1)
    return 100;
  const p = Math.round(((currentChapterIndex.value + 1) / totalChapters.value) * 100);
  return Math.min(100, Math.max(1, p));
});

/** 更新时钟 */
function updateClock() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  currentTime.value = `${hh}:${mm}`;
}

/** 重置自动隐藏倒计时 */
function resetAutoHideTimer() {
  if (autoHideTimer) {
    clearTimeout(autoHideTimer);
    autoHideTimer = null;
  }
  // 若未启用自动隐藏（用户固定了标题栏），或悬停中，或打开了抽屉/设置，不隐藏
  if (!props.settings.autoHideHeader || isHoveringHeader.value || showToc.value || showSettings.value) {
    return;
  }
  autoHideTimer = setTimeout(() => {
    if (!isHoveringHeader.value && !showToc.value && !showSettings.value) {
      showControls.value = false;
    }
  }, 3000);
}

/** 鼠标移动检测：靠近顶部呼出标题栏 */
function handleGlobalMouseMove(e: MouseEvent) {
  if (e.clientY <= 64) {
    if (!showControls.value) {
      showControls.value = true;
    }
    resetAutoHideTimer();
  }
}

/** 点击正文空白处切换控制栏显隐 */
function handleContentClick() {
  showControls.value = !showControls.value;
  if (showControls.value) {
    resetAutoHideTimer();
  }
}

/** 滚动事件处理：向下滚动时自动隐藏标题栏以达到沉浸体验 */
function handleScroll() {
  if (!scrollContainerRef.value)
    return;
  const st = scrollContainerRef.value.scrollTop;

  if (props.settings.autoHideHeader && showControls.value && !isHoveringHeader.value) {
    if (st > lastScrollTop + 20 && st > 80) {
      showControls.value = false;
    }
  }
  lastScrollTop = st;
}

/** 切换是否固定标题栏 */
function togglePinHeader() {
  const nextVal = !props.settings.autoHideHeader;
  emit('updateSettings', { autoHideHeader: nextVal });
  if (!nextVal) {
    showControls.value = true;
  }
  else {
    resetAutoHideTimer();
  }
}

/** 加载当前章节正文 */
async function loadChapter(index: number) {
  if (index < 0 || index >= props.book.chapters.length)
    return;
  isLoading.value = true;
  currentChapterIndex.value = index;

  try {
    // 1. 优先从本地 IndexedDB 缓存读取
    let content = await getChapterContent(props.book.id, index);

    // 2. 若未缓存且是在线章节，调用接口抓取并缓存
    if (!content) {
      const chap = props.book.chapters[index];
      if (chap && chap.url) {
        content = await fetchOnlineChapter(props.book.sourceId || 'biquge', chap.url);
        await saveChapterContent(props.book.id, index, content);
        chap.cached = true;
      }
    }

    chapterContent.value = content || t('novelReader.emptyChapterContent');

    // 自动重置滚动位置到顶部
    await nextTick();
    if (scrollContainerRef.value) {
      scrollContainerRef.value.scrollTop = 0;
    }

    // 记录阅读进度
    emit('updateProgress', index, progressPercent.value);
  }
  catch {
    chapterContent.value = t('novelReader.loadChapterFailed');
  }
  finally {
    isLoading.value = false;
    resetAutoHideTimer();
  }
}

/** 切换到上一章 */
function prevChapter() {
  if (currentChapterIndex.value > 0) {
    loadChapter(currentChapterIndex.value - 1);
  }
}

/** 切换到下一章 */
function nextChapter() {
  if (currentChapterIndex.value < props.book.chapters.length - 1) {
    loadChapter(currentChapterIndex.value + 1);
  }
}

/** 处理全局键盘快捷键 */
function handleKeyDown(event: KeyboardEvent) {
  if (showToc.value || showSettings.value) {
    if (event.key === 'Escape') {
      showToc.value = false;
      showSettings.value = false;
    }
    return;
  }

  if (event.key === 'Escape') {
    emit('back');
    return;
  }

  if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
    event.preventDefault();
    if (props.settings.pageMode === 'page') {
      if (scrollContainerRef.value) {
        const clientHeight = scrollContainerRef.value.clientHeight - 60;
        if (scrollContainerRef.value.scrollTop > 0) {
          scrollContainerRef.value.scrollBy({ top: -clientHeight, behavior: 'smooth' });
          return;
        }
      }
    }
    prevChapter();
  }
  else if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
    event.preventDefault();
    if (props.settings.pageMode === 'page') {
      if (scrollContainerRef.value) {
        const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.value;
        if (scrollTop + clientHeight < scrollHeight - 30) {
          scrollContainerRef.value.scrollBy({ top: clientHeight - 60, behavior: 'smooth' });
          return;
        }
      }
    }
    nextChapter();
  }
  else if (event.key.toLowerCase() === 'm') {
    showToc.value = !showToc.value;
  }
}

/** 微信读书主题配色表 */
const themeStyle = computed(() => {
  switch (props.settings.theme) {
    case 'parchment':
      return {
        '--reader-bg': '#f4ecd8',
        '--reader-text': '#332c23',
        '--reader-sub': '#7d7465',
        '--reader-border': 'rgba(92, 77, 60, 0.12)',
        '--reader-ctrl-bg': 'rgba(244, 236, 216, 0.96)',
      };
    case 'green':
      return {
        '--reader-bg': '#e3ede1',
        '--reader-text': '#243422',
        '--reader-sub': '#657863',
        '--reader-border': 'rgba(64, 88, 62, 0.12)',
        '--reader-ctrl-bg': 'rgba(227, 237, 225, 0.96)',
      };
    case 'night':
      return {
        '--reader-bg': '#222225',
        '--reader-text': '#b5b5ba',
        '--reader-sub': '#6e6e73',
        '--reader-border': 'rgba(255, 255, 255, 0.08)',
        '--reader-ctrl-bg': 'rgba(34, 34, 37, 0.96)',
      };
    case 'dark':
      return {
        '--reader-bg': '#000000',
        '--reader-text': '#8a8a8e',
        '--reader-sub': '#48484a',
        '--reader-border': 'rgba(255, 255, 255, 0.06)',
        '--reader-ctrl-bg': 'rgba(18, 18, 20, 0.96)',
      };
    case 'white':
    default:
      return {
        '--reader-bg': '#fbfbfd',
        '--reader-text': '#1d1d1f',
        '--reader-sub': '#86868b',
        '--reader-border': 'rgba(0, 0, 0, 0.08)',
        '--reader-ctrl-bg': 'rgba(255, 255, 255, 0.96)',
      };
  }
});

/** 字体样式 */
const fontClass = computed(() => {
  switch (props.settings.fontFamily) {
    case 'serif':
      return 'font-serif-sc';
    case 'kaiti':
      return 'font-kaiti-sc';
    case 'sans':
    default:
      return 'font-sans-sc';
  }
});

/** 分段渲染内容 */
const paragraphs = computed(() => {
  return chapterContent.value
    .split(/\r?\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean);
});

onMounted(() => {
  updateClock();
  timerClock = setInterval(updateClock, 30000);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('mousemove', handleGlobalMouseMove);
  loadChapter(currentChapterIndex.value);
  resetAutoHideTimer();
});

onUnmounted(() => {
  if (timerClock)
    clearInterval(timerClock);
  if (autoHideTimer)
    clearTimeout(autoHideTimer);
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('mousemove', handleGlobalMouseMove);
});

watch(
  () => props.book.id,
  () => {
    currentChapterIndex.value = props.book.currentChapterIndex || 0;
    loadChapter(currentChapterIndex.value);
  },
);
</script>

<template>
  <div class="reader-container reader-view" :style="themeStyle" :class="fontClass">
    <!-- 顶部常驻/悬浮导航栏（微信读书质感，支持自动隐藏） -->
    <header
      class="reader-header"
      :class="{ 'is-hidden': !showControls }"
      @mouseenter="isHoveringHeader = true"
      @mouseleave="
        isHoveringHeader = false;
        resetAutoHideTimer();
      "
    >
      <button class="icon-btn nav-back-btn" :title="t('novelReader.backToShelf')" @click="emit('back')">
        <ArrowLeft :size="18" />
      </button>

      <div class="header-title reader-title text-truncate">
        {{ book.title }}
      </div>

      <div class="header-actions">
        <!-- 固定/自动隐藏切换按钮 -->
        <button
          class="icon-btn"
          :title="settings.autoHideHeader ? t('novelReader.pinHeader') : t('novelReader.unpinHeader')"
          @click="togglePinHeader"
        >
          <PinOff v-if="settings.autoHideHeader" :size="16" />
          <Pin v-else :size="16" class="pinned-active" />
        </button>

        <button class="icon-btn" :title="t('novelReader.tableOfContents')" @click="showToc = true">
          <List :size="18" />
        </button>

        <button class="icon-btn" :title="t('novelReader.settings')" @click="showSettings = true">
          <SlidersHorizontal :size="18" />
        </button>
      </div>
    </header>

    <!-- 中间正文阅读区域（自适应窗口宽度与高度） -->
    <div ref="scrollContainerRef" class="reader-body" @click="handleContentClick" @scroll.passive="handleScroll">
      <div
        class="content-wrapper"
        :style="{
          fontSize: `${settings.fontSize}px`,
          lineHeight: settings.lineHeight,
        }"
      >
        <!-- 章节大标题 -->
        <h1 class="chapter-title">
          {{ currentChapter.title }}
        </h1>

        <!-- 加载中提示 -->
        <div v-if="isLoading" class="loading-box">
          <div class="loading-spinner" />
          <span>{{ t('novelReader.loadingChapter') }}</span>
        </div>

        <!-- 章节正文段落 -->
        <div v-else class="paragraphs-list">
          <p
            v-for="(para, idx) in paragraphs"
            :key="idx"
            class="content-p"
            :class="{ 'content-indent': settings.indent }"
          >
            {{ para }}
          </p>
        </div>

        <!-- 章节末尾切换翻页控制 -->
        <div v-if="!isLoading" class="chapter-footer-nav">
          <button class="chapter-switch-btn" :disabled="currentChapterIndex <= 0" @click.stop="prevChapter">
            <ChevronLeft :size="15" />
            <span>{{ t('novelReader.prevChapter') }}</span>
          </button>
          <div class="chapter-footer-status">
            {{ currentChapterIndex + 1 }} / {{ totalChapters }}
          </div>
          <button
            class="chapter-switch-btn"
            :disabled="currentChapterIndex >= totalChapters - 1"
            @click.stop="nextChapter"
          >
            <span>{{ t('novelReader.nextChapter') }}</span>
            <ChevronRight :size="15" />
          </button>
        </div>
      </div>
    </div>

    <!-- 底部极简常驻微状态栏（随标题栏同步自动隐藏） -->
    <footer class="reader-footer" :class="{ 'is-hidden': !showControls }">
      <div class="footer-left text-truncate">
        <span class="footer-chapter-name">{{ currentChapter.title }}</span>
      </div>
      <div class="footer-center">
        <span class="footer-hint">{{ t('novelReader.keyHint') }}</span>
      </div>
      <div class="footer-right">
        <span class="footer-percent">{{ progressPercent }}%</span>
        <span class="footer-clock">{{ currentTime }}</span>
      </div>
    </footer>

    <!-- 目录侧边抽屉 -->
    <TocDrawer
      :visible="showToc"
      :chapters="book.chapters"
      :current-index="currentChapterIndex"
      :book-title="book.title"
      @close="showToc = false"
      @select="loadChapter"
    />

    <!-- 排版设置面板 -->
    <ReaderSettingsModal
      :visible="showSettings"
      :settings="settings"
      @close="showSettings = false"
      @update="emit('updateSettings', $event)"
    />
  </div>
</template>

<style scoped>
.reader-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  position: relative;
  background-color: var(--reader-bg);
  color: var(--reader-text);
  user-select: text;
  overflow: hidden;
}

/* 字体设定 */
.font-sans-sc {
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
}

.font-serif-sc {
  font-family:
    'Songti SC',
    'Noto Serif SC',
    'STSong',
    serif,
    -apple-system;
}

.font-kaiti-sc {
  font-family: 'Kaiti SC', 'STKaiti', 'KaiTi', cursive, serif;
}

/* 顶部导航栏（支持自动隐藏动画） */
.reader-header {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  background: var(--reader-ctrl-bg);
  border-bottom: 1px solid var(--reader-border);
  backdrop-filter: blur(20px);
  z-index: 50;
  user-select: none;
  transition:
    transform 0.28s cubic-bezier(0.16, 1, 0.3, 1),
    opacity 0.22s ease;
}

.reader-header.is-hidden {
  transform: translateY(-100%);
  opacity: 0;
  pointer-events: none;
}

.header-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--reader-text);
  max-width: 50%;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.icon-btn {
  background: transparent;
  border: none;
  color: var(--reader-sub);
  width: 32px;
  height: 32px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.15s ease;
}

.icon-btn:hover {
  background: var(--reader-border);
  color: var(--reader-text);
}

.pinned-active {
  color: var(--color-accent, #3b82f6);
}

/* 中间阅读主体（弹性自适应视口） */
.reader-body {
  flex: 1;
  overflow-y: auto;
  position: relative;
  scroll-behavior: smooth;
}

/* 微信读书质感弹性排版包装 */
.content-wrapper {
  width: 100%;
  max-width: min(860px, 92vw);
  margin: 0 auto;
  padding-left: clamp(20px, 4vw, 56px);
  padding-right: clamp(20px, 4vw, 56px);
  padding-top: 54px;
  padding-bottom: 72px;
  box-sizing: border-box;
}

.chapter-title {
  font-size: 1.45em;
  font-weight: 700;
  margin-bottom: 2.2em;
  margin-top: 0.8em;
  color: var(--reader-text);
  letter-spacing: -0.3px;
  line-height: 1.35;
}

/* 段落文字 */
.paragraphs-list {
  display: flex;
  flex-direction: column;
}

.content-p {
  margin: 0 0 1.25em 0;
  color: var(--reader-text);
  text-align: justify;
  word-break: break-word;
  transition:
    font-size 0.15s ease,
    line-height 0.15s ease;
}

.content-indent {
  text-indent: 2em;
}

/* 加载指示 */
.loading-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 120px 0;
  gap: 16px;
  color: var(--reader-sub);
  font-size: 14px;
}

.loading-spinner {
  width: 28px;
  height: 28px;
  border: 2.5px solid var(--reader-border);
  border-top-color: var(--reader-text);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

/* 底部极简状态栏 */
.reader-footer {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 28px;
  padding: 0 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--reader-sub);
  background: var(--reader-ctrl-bg);
  border-top: 1px solid var(--reader-border);
  user-select: none;
  z-index: 40;
  backdrop-filter: blur(16px);
  transition:
    transform 0.28s cubic-bezier(0.16, 1, 0.3, 1),
    opacity 0.22s ease;
}

.reader-footer.is-hidden {
  transform: translateY(100%);
  opacity: 0;
  pointer-events: none;
}

.footer-left {
  max-width: 35%;
}

.footer-chapter-name {
  opacity: 0.85;
}

.footer-center {
  opacity: 0.6;
  font-size: 10px;
}

.footer-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.footer-percent {
  font-weight: 500;
}

/* 章节底端切换按钮 */
.chapter-footer-nav {
  margin-top: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 24px;
  border-top: 1px dashed var(--reader-border);
  user-select: none;
}

.chapter-switch-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  background: transparent;
  border: 1px solid var(--reader-border);
  color: var(--reader-text);
  padding: 8px 16px;
  border-radius: 20px;
  font-size: 13px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.chapter-switch-btn:hover:not(:disabled) {
  background: var(--reader-border);
}

.chapter-switch-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.chapter-footer-status {
  font-size: 12px;
  color: var(--reader-sub);
}

.text-truncate {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
