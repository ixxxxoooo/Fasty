<!-- @author ixxxxoooo -->
<!-- 字数统计插件（Word Counter）— 纯原生 Vue 3 核心内置组件，多维文本特征与语言分析 -->
<script setup lang="ts">
import type { WordCountResult } from './wordCounterUtils';
import { Check, ClipboardPaste, Copy, Sparkles, Trash2 } from 'lucide-vue-next';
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

/** 统计卡片（按原型：总览优先，细分其后），避免模板内重复计算 */
const stats = computed(() => {
  const m = currentMetrics.value;
  return [
    { key: 'words', label: t('wordCounter.totalWords'), value: m.words, sub: t('wordCounter.totalWordsSub') },
    {
      key: 'chars',
      label: t('wordCounter.totalChars'),
      value: m.chars,
      sub: `${t('wordCounter.charsNoSpace')} ${m.charsNoSpace}`,
    },
    {
      key: 'lines',
      label: `${t('wordCounter.lines')} / ${t('wordCounter.paragraphs')}`,
      value: `${m.lines} / ${m.paragraphs}`,
      sub: '',
    },
    { key: 'reading', label: t('wordCounter.readingTime'), value: formatDuration(m.readingSeconds).text, sub: '' },
    { key: 'cn', label: t('wordCounter.cnChars'), value: m.cnChars, sub: t('wordCounter.cnCharsSub') },
    { key: 'en', label: t('wordCounter.enWords'), value: m.enWords, sub: t('wordCounter.enWordsSub') },
    { key: 'punct', label: t('wordCounter.punctuations'), value: m.punctuations, sub: '' },
    { key: 'num', label: t('wordCounter.numbers'), value: m.numbers, sub: '' },
    { key: 'speech', label: t('wordCounter.speechTime'), value: formatDuration(m.speechSeconds).text, sub: '' },
  ];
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
  <div class="pl-root">
    <div class="pl-toolbar">
      <button type="button" class="pl-btn" :title="t('wordCounter.sample')" @click="applySample">
        <Sparkles :size="14" />
        {{ t('wordCounter.sample') }}
      </button>
      <button type="button" class="pl-btn" :title="t('wordCounter.paste')" @click="pasteFromClipboard">
        <ClipboardPaste :size="14" />
        {{ t('wordCounter.paste') }}
      </button>
      <button type="button" class="pl-btn ghost" :title="`${t('wordCounter.clear')} (⌘K)`" @click="clearText">
        <Trash2 :size="14" />
        {{ t('wordCounter.clear') }}
      </button>
      <span class="pl-grow" />
      <span v-if="isSelectionMode" class="pl-chip accent">{{
        t('wordCounter.selectionCount', { count: selectionText.length })
      }}</span>
      <button
        type="button"
        class="pl-btn primary"
        :title="`${t('wordCounter.copyReport')} (⌘Enter)`"
        @click="copyReport"
      >
        <Check v-if="copied" :size="14" />
        <Copy v-else :size="14" />
        {{ copied ? t('wordCounter.copied') : t('wordCounter.copyReport') }}
      </button>
    </div>

    <div class="pl-pad">
      <div class="wc-stats">
        <div v-for="stat in stats" :key="stat.key" class="pl-stat">
          <small>{{ stat.label }}</small>
          <b>{{ stat.value }}</b>
          <em v-if="stat.sub">{{ stat.sub }}</em>
        </div>
      </div>

      <textarea
        ref="textareaRef"
        v-model="inputText"
        class="pl-ta wc-textarea"
        :placeholder="t('wordCounter.placeholder')"
        spellcheck="false"
        @select="updateSelection"
        @mouseup="updateSelection"
        @keyup="updateSelection"
      />
    </div>

    <div class="pl-foot">
      <span>{{ t('wordCounter.footerHint') }}</span>
      <span>{{ t('wordCounter.charBrief', { count: inputText.length }) }}</span>
    </div>
  </div>
</template>

<style scoped>
/* 统计卡片自适应列数 */
.wc-stats {
  display: grid;
  flex-shrink: 0;
  grid-template-columns: repeat(auto-fill, minmax(116px, 1fr));
  gap: var(--space-4);
}

/* 文本框占满剩余高度 */
.wc-textarea {
  flex: 1;
  min-height: 96px;
}
</style>
