<!-- @author ixxxxoooo -->
<!-- 字数统计插件（Word Counter）— 纯原生 Vue 3 核心内置组件，多维文本特征与语言分析 -->
<script setup lang="ts">
import type { WordCountResult } from './wordCounterUtils';
import { Check, ClipboardPaste, Copy, FileText, Sparkles, Trash2 } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { analyzeText, formatDuration, generateReport, SAMPLE_TEXT } from './wordCounterUtils';

const { t } = useI18n();

// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const pluginData = inject<Record<string, any>>('pluginData', {});
// eslint-disable-next-line ts/no-explicit-any -- initialContent 由启动器动态注入，类型不固定
const initialContent = inject<any>('initialContent', '');

const inputText = ref('');
const textareaRef = ref<HTMLTextAreaElement | null>(null);

// 划选局部文本状态
const selectionText = ref('');
const isSelectionMode = computed(() => selectionText.value.length > 0);

// 当前生效的分析指标
const currentMetrics = computed<WordCountResult>(() => {
  const text = isSelectionMode.value ? selectionText.value : inputText.value;
  return analyzeText(text);
});

// 复制状态与定时器
const copied = ref(false);
let copyTimer: ReturnType<typeof setTimeout> | null = null;

// 监听 selection 变化
function updateSelection() {
  const el = textareaRef.value;
  if (!el) {
    selectionText.value = '';
    return;
  }
  const start = el.selectionStart;
  const end = el.selectionEnd;
  if (typeof start === 'number' && typeof end === 'number' && start !== end) {
    selectionText.value = el.value.substring(start, end);
  }
  else {
    selectionText.value = '';
  }
}

// 动作处理
function applySample() {
  inputText.value = SAMPLE_TEXT;
  selectionText.value = '';
  textareaRef.value?.focus();
}

async function pasteFromClipboard() {
  try {
    let text = '';
    if (navigator.clipboard?.readText) {
      text = await navigator.clipboard.readText();
    }
    if (!text) {
      const history = await fasty.clipboard.getHistory(1);
      if (history && history.length > 0 && history[0].type === 'text') {
        text = history[0].content;
      }
    }
    if (text) {
      inputText.value = text;
      selectionText.value = '';
    }
  }
  catch (e: unknown) {
    logger.debug('word-counter', '读取剪贴板失败', e);
  }
}

function clearText() {
  inputText.value = '';
  selectionText.value = '';
  textareaRef.value?.focus();
}

async function copyReport() {
  const report = generateReport(
    currentMetrics.value,
    isSelectionMode.value ? t('wordCounter.selectionReportTitle') : t('wordCounter.reportTitle'),
  );
  try {
    await fasty.clipboard.write(report);
    copied.value = true;
    if (copyTimer)
      clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied.value = false;
    }, 1500);
  }
  catch (e: unknown) {
    logger.warn('word-counter', '复制报告失败', e);
  }
}

// 键盘快捷键监听 (Cmd+K 清空, Cmd+Enter 复制报告)
function onKeydown(e: KeyboardEvent) {
  const isMeta = e.metaKey || e.ctrlKey;
  if (isMeta && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    clearText();
  }
  else if (isMeta && e.key === 'Enter') {
    e.preventDefault();
    void copyReport();
  }
}

onMounted(() => {
  // 从外部进入内容或 pluginData 恢复
  if (pluginData?.content && typeof pluginData.content === 'string') {
    inputText.value = pluginData.content;
  }
  else if (initialContent?.value) {
    inputText.value = String(initialContent.value);
  }

  window.addEventListener('keydown', onKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown);
  if (copyTimer) {
    clearTimeout(copyTimer);
    copyTimer = null;
  }
});

watch(inputText, (newVal) => {
  if (pluginData) {
    pluginData.content = newVal;
  }
});
</script>

<template>
  <div class="wc-container">
    <!-- 顶部操作栏 -->
    <header class="wc-header">
      <div class="wc-header-left">
        <div class="wc-brand">
          <FileText :size="16" class="wc-brand-icon" />
          <span class="wc-brand-title">{{ t('wordCounter.title') }}</span>
        </div>
        <transition name="fade">
          <div v-if="isSelectionMode" class="wc-selection-badge">
            <span class="wc-badge-dot" />
            <span>{{ t('wordCounter.selectionCount', { count: selectionText.length }) }}</span>
          </div>
        </transition>
      </div>

      <div class="wc-header-actions">
        <button class="wc-btn wc-btn-ghost" :title="t('wordCounter.sample')" @click="applySample">
          <Sparkles :size="13" />
          <span>{{ t('wordCounter.sample') }}</span>
        </button>
        <button class="wc-btn wc-btn-secondary" :title="t('wordCounter.paste')" @click="pasteFromClipboard">
          <ClipboardPaste :size="13" />
          <span>{{ t('wordCounter.paste') }}</span>
        </button>
        <button class="wc-btn wc-btn-ghost" :title="`${t('wordCounter.clear')} (⌘K)`" @click="clearText">
          <Trash2 :size="13" />
          <span>{{ t('wordCounter.clear') }}</span>
        </button>
        <button class="wc-btn wc-btn-primary" :title="`${t('wordCounter.copyReport')} (⌘Enter)`" @click="copyReport">
          <Check v-if="copied" :size="13" />
          <Copy v-else :size="13" />
          <span>{{ copied ? t('wordCounter.copied') : t('wordCounter.copyReport') }}</span>
        </button>
      </div>
    </header>

    <!-- 中部文本输入卡片 -->
    <section class="wc-editor-card">
      <textarea
        ref="textareaRef"
        v-model="inputText"
        class="wc-textarea"
        :placeholder="t('wordCounter.placeholder')"
        spellcheck="false"
        @select="updateSelection"
        @mouseup="updateSelection"
        @keyup="updateSelection"
      />
      <div class="wc-editor-footer">
        <span class="wc-editor-hint">{{ t('wordCounter.footerHint') }}</span>
        <span class="wc-char-brief">{{ t('wordCounter.charBrief', { count: inputText.length }) }}</span>
      </div>
    </section>

    <!-- 核心统计大卡片 (Hero Grid) -->
    <section class="wc-metrics-hero">
      <div class="wc-metric-tile primary">
        <div class="wc-tile-header">
          <span class="wc-tile-label">{{ t('wordCounter.cnChars') }}</span>
          <span class="wc-tile-tag">CN</span>
        </div>
        <div class="wc-tile-value">
          {{ currentMetrics.cnChars }}
        </div>
        <div class="wc-tile-sub">
          {{ t('wordCounter.cnCharsSub') }}
        </div>
      </div>

      <div class="wc-metric-tile primary">
        <div class="wc-tile-header">
          <span class="wc-tile-label">{{ t('wordCounter.enWords') }}</span>
          <span class="wc-tile-tag">EN</span>
        </div>
        <div class="wc-tile-value">
          {{ currentMetrics.enWords }}
        </div>
        <div class="wc-tile-sub">
          {{ t('wordCounter.enWordsSub') }}
        </div>
      </div>

      <div class="wc-metric-tile accent">
        <div class="wc-tile-header">
          <span class="wc-tile-label">{{ t('wordCounter.totalWords') }}</span>
          <span class="wc-tile-tag">Total</span>
        </div>
        <div class="wc-tile-value">
          {{ currentMetrics.words }}
        </div>
        <div class="wc-tile-sub">
          {{ t('wordCounter.totalWordsSub') }}
        </div>
      </div>

      <div class="wc-metric-tile">
        <div class="wc-tile-header">
          <span class="wc-tile-label">{{ t('wordCounter.totalChars') }}</span>
          <span class="wc-tile-tag">Chars</span>
        </div>
        <div class="wc-tile-value">
          {{ currentMetrics.chars }}
        </div>
        <div class="wc-tile-sub">
          {{ t('wordCounter.totalCharsSub') }}
        </div>
      </div>
    </section>

    <!-- 细分统计与时间预估网格 -->
    <section class="wc-metrics-details">
      <div class="wc-detail-cell">
        <span class="wc-detail-label">{{ t('wordCounter.charsNoSpace') }}</span>
        <span class="wc-detail-value">{{ currentMetrics.charsNoSpace }}</span>
      </div>
      <div class="wc-detail-cell">
        <span class="wc-detail-label">{{ t('wordCounter.lines') }}</span>
        <span class="wc-detail-value">{{ currentMetrics.lines }}</span>
      </div>
      <div class="wc-detail-cell">
        <span class="wc-detail-label">{{ t('wordCounter.paragraphs') }}</span>
        <span class="wc-detail-value">{{ currentMetrics.paragraphs }}</span>
      </div>
      <div class="wc-detail-cell">
        <span class="wc-detail-label">{{ t('wordCounter.punctuations') }}</span>
        <span class="wc-detail-value">{{ currentMetrics.punctuations }}</span>
      </div>
      <div class="wc-detail-cell">
        <span class="wc-detail-label">{{ t('wordCounter.numbers') }}</span>
        <span class="wc-detail-value">{{ currentMetrics.numbers }}</span>
      </div>
      <div class="wc-detail-cell">
        <span class="wc-detail-label">{{ t('wordCounter.readingTime') }}</span>
        <span class="wc-detail-value highlight">
          {{ formatDuration(currentMetrics.readingSeconds).text }}
        </span>
      </div>
      <div class="wc-detail-cell">
        <span class="wc-detail-label">{{ t('wordCounter.speechTime') }}</span>
        <span class="wc-detail-value highlight">
          {{ formatDuration(currentMetrics.speechSeconds).text }}
        </span>
      </div>
    </section>
  </div>
</template>

<style scoped>
@import './WordCounter.css';
</style>
