<!-- @author ixxxxoooo -->
<!-- 微信读书风格沉浸式小说阅读器主视图，支持窗口自适应弹性排版、标题栏智能自动隐藏、5 大主题与 3 大中文字体族 -->
<script setup lang="ts">
import type { Book, ReaderSettings } from '../types';
import { ArrowLeft, ChevronLeft, ChevronRight, List, Pin, PinOff, SlidersHorizontal } from 'lucide-vue-next';
import { useReaderView } from '../composables/useReaderView';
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

const {
  t,
  currentChapterIndex,
  isLoading,
  showControls,
  isHoveringHeader,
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
} = useReaderView(props, emit);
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
            :key="`${currentChapterIndex}-${idx}-${para.slice(0, 32)}`"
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
@import './ReaderView.css';
</style>
