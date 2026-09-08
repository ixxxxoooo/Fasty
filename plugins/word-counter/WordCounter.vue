<!-- @author ixxxxoooo -->
<!-- 字数统计插件（Word Counter）— 纯原生 Vue 3 核心内置组件，多维文本特征与语言分析 -->
<script setup lang="ts">
import type { WordCountResult } from './wordCounterUtils';
import { Check, ClipboardPaste, Copy, FileText, Sparkles, Trash2 } from 'lucide-vue-next';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { analyzeText, formatDuration, generateReport, SAMPLE_TEXT } from './wordCounterUtils';

const { t } = useI18n();

const pluginData = inject<Record<string, any>>('pluginData', {});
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
  catch {
    // 忽略剪贴板读取异常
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
  catch {
    // 忽略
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
.wc-container {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 14px 18px 20px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: var(--color-bg-primary, #f8fafc);
  color: var(--color-text-primary, #1e293b);
  overflow-y: auto;
  user-select: none;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, sans-serif;
}

:global(.dark) .wc-container {
  background: var(--color-bg-primary, #0f172a);
  color: var(--color-text-primary, #f1f5f9);
}

/* ──────────────── 顶部操作栏 ──────────────── */
.wc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  gap: 12px;
}
.wc-header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}
.wc-brand {
  display: flex;
  align-items: center;
  gap: 6px;
}
.wc-brand-icon {
  color: #3b82f6;
}
.wc-brand-title {
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.3px;
}
.wc-selection-badge {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 20px;
  background: rgba(59, 130, 246, 0.12);
  color: #2563eb;
  font-size: 11px;
  font-weight: 500;
}
:global(.dark) .wc-selection-badge {
  background: rgba(59, 130, 246, 0.24);
  color: #93c5fd;
}
.wc-badge-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #3b82f6;
}

.wc-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.wc-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  border: none;
  transition: all 0.15s ease;
}
.wc-btn-ghost {
  background: transparent;
  color: inherit;
  opacity: 0.75;
}
.wc-btn-ghost:hover {
  background: rgba(0, 0, 0, 0.06);
  opacity: 1;
}
:global(.dark) .wc-btn-ghost:hover {
  background: rgba(255, 255, 255, 0.1);
}

.wc-btn-secondary {
  background: rgba(0, 0, 0, 0.06);
  color: inherit;
}
:global(.dark) .wc-btn-secondary {
  background: rgba(255, 255, 255, 0.1);
}
.wc-btn-secondary:hover {
  background: rgba(0, 0, 0, 0.1);
}
:global(.dark) .wc-btn-secondary:hover {
  background: rgba(255, 255, 255, 0.16);
}

.wc-btn-primary {
  background: #3b82f6;
  color: #ffffff;
}
.wc-btn-primary:hover {
  background: #2563eb;
}

/* ──────────────── 文本编辑卡片 ──────────────── */
.wc-editor-card {
  position: relative;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-secondary, #ffffff);
  border: 1px solid var(--color-border, rgba(0, 0, 0, 0.08));
  border-radius: 10px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
  flex: 1;
  min-height: 160px;
}
:global(.dark) .wc-editor-card {
  background: var(--color-bg-secondary, #1e293b);
  border-color: var(--color-border, rgba(255, 255, 255, 0.08));
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

.wc-textarea {
  flex: 1;
  width: 100%;
  box-sizing: border-box;
  padding: 12px 14px;
  border: none;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.6;
  resize: none;
  outline: none;
  user-select: text;
}
.wc-textarea::placeholder {
  color: rgba(148, 163, 184, 0.8);
}

.wc-editor-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 14px;
  border-top: 1px solid var(--color-border, rgba(0, 0, 0, 0.05));
  font-size: 11px;
  opacity: 0.65;
}
.wc-char-brief {
  font-weight: 600;
  font-family: ui-monospace, Menlo, Monaco, Consolas, monospace;
}

/* ──────────────── 核心统计大卡片 ──────────────── */
.wc-metrics-hero {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  flex-shrink: 0;
}
.wc-metric-tile {
  background: var(--color-bg-secondary, #ffffff);
  border: 1px solid var(--color-border, rgba(0, 0, 0, 0.08));
  border-radius: 10px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  user-select: text;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.03);
}
:global(.dark) .wc-metric-tile {
  background: var(--color-bg-secondary, #1e293b);
  border-color: var(--color-border, rgba(255, 255, 255, 0.08));
}

.wc-tile-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  opacity: 0.7;
}
.wc-tile-tag {
  font-size: 9px;
  padding: 1px 4px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.06);
  font-weight: 600;
}
:global(.dark) .wc-tile-tag {
  background: rgba(255, 255, 255, 0.1);
}

.wc-tile-value {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.5px;
  margin: 4px 0 2px 0;
  font-family: ui-monospace, Menlo, Monaco, Consolas, monospace;
}
.wc-metric-tile.primary .wc-tile-value {
  color: #3b82f6;
}
.wc-metric-tile.accent .wc-tile-value {
  color: #8b5cf6;
}

.wc-tile-sub {
  font-size: 10px;
  opacity: 0.55;
}

/* ──────────────── 细分统计与时长网格 ──────────────── */
.wc-metrics-details {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
  gap: 8px;
  flex-shrink: 0;
}
.wc-detail-cell {
  background: var(--color-bg-secondary, #ffffff);
  border: 1px solid var(--color-border, rgba(0, 0, 0, 0.06));
  border-radius: 8px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  user-select: text;
}
:global(.dark) .wc-detail-cell {
  background: var(--color-bg-secondary, #1e293b);
  border-color: var(--color-border, rgba(255, 255, 255, 0.06));
}

.wc-detail-label {
  font-size: 10px;
  opacity: 0.65;
}
.wc-detail-value {
  font-size: 13px;
  font-weight: 600;
  font-family: ui-monospace, Menlo, Monaco, Consolas, monospace;
}
.wc-detail-value.highlight {
  color: #10b981;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
