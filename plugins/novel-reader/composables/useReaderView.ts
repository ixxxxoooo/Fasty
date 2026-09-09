// @author ixxxxoooo
// 小说阅读器主视图 — 章节加载、控制栏自动隐藏、键盘导航与主题排版

import type { Book, ReaderSettings } from '../types';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { logger } from '@/utils/logger';
import { fetchOnlineChapter } from '../sources/sourceManager';
import { getChapterContent, saveChapterContent } from '../storage/chapterDb';

export interface UseReaderViewProps {
  book: Book
  settings: ReaderSettings
}

export interface UseReaderViewEmit {
  (e: 'back'): void
  (e: 'updateProgress', chapterIndex: number, percent: number): void
  (e: 'updateSettings', newSettings: Partial<ReaderSettings>): void
}

export function useReaderView(props: UseReaderViewProps, emit: UseReaderViewEmit) {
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
  function updateClock(): void {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    currentTime.value = `${hh}:${mm}`;
  }

  /** 重置自动隐藏倒计时 */
  function resetAutoHideTimer(): void {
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
  function handleGlobalMouseMove(e: MouseEvent): void {
    if (e.clientY <= 64) {
      if (!showControls.value) {
        showControls.value = true;
      }
      resetAutoHideTimer();
    }
  }

  /** 点击正文空白处切换控制栏显隐 */
  function handleContentClick(): void {
    showControls.value = !showControls.value;
    if (showControls.value) {
      resetAutoHideTimer();
    }
  }

  /** 滚动事件处理：向下滚动时自动隐藏标题栏以达到沉浸体验 */
  function handleScroll(): void {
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
  function togglePinHeader(): void {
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
  async function loadChapter(index: number): Promise<void> {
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
    catch (e: unknown) {
      logger.warn('novel-reader', '加载章节失败', e);
      chapterContent.value = t('novelReader.loadChapterFailed');
    }
    finally {
      isLoading.value = false;
      resetAutoHideTimer();
    }
  }

  /** 切换到上一章 */
  function prevChapter(): void {
    if (currentChapterIndex.value > 0) {
      loadChapter(currentChapterIndex.value - 1);
    }
  }

  /** 切换到下一章 */
  function nextChapter(): void {
    if (currentChapterIndex.value < props.book.chapters.length - 1) {
      loadChapter(currentChapterIndex.value + 1);
    }
  }

  /** 处理全局键盘快捷键 */
  function handleKeyDown(event: KeyboardEvent): void {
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

  return {
    t,
    currentChapterIndex,
    isLoading,
    showControls,
    isHoveringHeader, // 模板 header 悬停事件需直接修改
    showToc,
    showSettings,
    currentTime,
    scrollContainerRef,
    currentChapter,
    totalChapters,
    progressPercent,
    resetAutoHideTimer,
    handleContentClick,
    handleScroll,
    togglePinHeader,
    loadChapter,
    prevChapter,
    nextChapter,
    themeStyle,
    fontClass,
    paragraphs,
  };
}
