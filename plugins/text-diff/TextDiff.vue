<!-- @author ixxxxoooo -->
<!-- 文本对比工具 — 左右分栏 CodeMirror 编辑器 + 差异高亮 -->
<script setup lang="ts">
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { rust } from '@codemirror/lang-rust';
import { sql } from '@codemirror/lang-sql';
import { xml } from '@codemirror/lang-xml';
import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { ArrowLeftRight, Check, Copy, Trash2 } from 'lucide-vue-next';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';

/** 插件数据共享 */
const pluginData = inject<Record<string, string>>('pluginData', {});
const { t } = useI18n();

const leftText = ref('');
const rightText = ref('');
const language = ref('text');
const copied = ref(false);

/** 检测当前是否深色主题 */
const isDark = ref(document.documentElement.classList.contains('dark'));
let themeObserver: MutationObserver | null = null;
let copyTimer: ReturnType<typeof setTimeout> | null = null;

const leftRef = ref<HTMLDivElement>();
const rightRef = ref<HTMLDivElement>();
let leftView: EditorView | null = null;
let rightView: EditorView | null = null;
let isUpdatingLeft = false;
let isUpdatingRight = false;

/** 支持的语言列表 */
const languages = computed(() => [
  { value: 'text', label: t('textDiff.languages.text') },
  { value: 'json', label: t('textDiff.languages.json') },
  { value: 'javascript', label: t('textDiff.languages.javascript') },
  { value: 'html', label: t('textDiff.languages.html') },
  { value: 'css', label: t('textDiff.languages.css') },
  { value: 'xml', label: t('textDiff.languages.xml') },
  { value: 'markdown', label: t('textDiff.languages.markdown') },
  { value: 'python', label: t('textDiff.languages.python') },
  { value: 'java', label: t('textDiff.languages.java') },
  { value: 'sql', label: t('textDiff.languages.sql') },
  { value: 'rust', label: t('textDiff.languages.rust') },
  { value: 'cpp', label: t('textDiff.languages.cpp') },
]);

/** 同步到 pluginData */
watch(leftText, (val) => {
  pluginData.leftText = val;
});
watch(rightText, (val) => {
  pluginData.rightText = val;
});

/**
 * 简单行级 Diff 算法 — 返回差异行索引
 * @param a 左侧文本行
 * @param b 右侧文本行
 * @returns 左右各自的差异行号集合
 */
function computeDiffLines(a: string[], b: string[]): { leftDiff: Set<number>, rightDiff: Set<number> } {
  const leftDiff = new Set<number>();
  const rightDiff = new Set<number>();

  // LCS 动态规划
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }

  // 回溯找差异行
  let i = m;
  let j = n;
  const matchedLeft = new Set<number>();
  const matchedRight = new Set<number>();
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      matchedLeft.add(i - 1);
      matchedRight.add(j - 1);
      i--;
      j--;
    }
    else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    }
    else {
      j--;
    }
  }

  for (let k = 0; k < m; k++) {
    if (!matchedLeft.has(k))
      leftDiff.add(k + 1);
  }
  for (let k = 0; k < n; k++) {
    if (!matchedRight.has(k))
      rightDiff.add(k + 1);
  }

  return { leftDiff, rightDiff };
}

/** Diff 结果 */
const diffResult = computed(() => {
  if (!leftText.value && !rightText.value)
    return null;
  const leftLines = leftText.value.split('\n');
  const rightLines = rightText.value.split('\n');
  return computeDiffLines(leftLines, rightLines);
});

/** 差异统计 */
const diffStats = computed(() => {
  if (!diffResult.value)
    return { added: 0, removed: 0, same: false };
  return {
    added: diffResult.value.rightDiff.size,
    removed: diffResult.value.leftDiff.size,
    same: diffResult.value.leftDiff.size === 0 && diffResult.value.rightDiff.size === 0,
  };
});

/**
 * 获取语言扩展
 * @param lang 语言标识
 * @returns 扩展数组
 */
function getLanguageExtension(lang: string) {
  const map: Record<string, () => ReturnType<typeof json>> = {
    json,
    javascript,
    html,
    css,
    xml,
    markdown,
    python,
    java,
    sql,
    rust,
    cpp,
  };
  return map[lang] ? [map[lang]()] : [];
}

/**
 * 构建编辑器扩展
 * @param side 左/右
 * @returns 扩展数组
 */
function buildExtensions(side: 'left' | 'right') {
  return [
    lineNumbers(),
    history(),
    bracketMatching(),
    closeBrackets(),
    keymap.of([...defaultKeymap, ...historyKeymap, ...closeBracketsKeymap]),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    ...getLanguageExtension(language.value),
    ...(isDark.value ? [oneDark] : []),
    EditorView.theme({
      '&': { height: '100%', fontSize: '13px', fontFamily: 'var(--font-mono)' },
      '.cm-content': { padding: '4px 0' },
      '.cm-gutters': {
        backgroundColor: isDark.value ? '#1c1c1e' : '#f5f5f7',
        color: isDark.value ? '#6e6e73' : '#86868b',
        border: 'none',
        borderRight: `1px solid ${isDark.value ? '#38383a' : '#e5e5ea'}`,
      },
      '.cm-activeLine': {
        backgroundColor: isDark.value ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
      },
      '.cm-scroller': { overflow: 'auto' },
    }),
    EditorView.updateListener.of((update) => {
      if (!update.docChanged)
        return;
      const val = update.state.doc.toString();
      if (side === 'left' && !isUpdatingLeft) {
        leftText.value = val;
      }
      if (side === 'right' && !isUpdatingRight) {
        rightText.value = val;
      }
    }),
  ];
}

/**
 * 创建编辑器
 * @param side 左/右
 */
function createEditor(side: 'left' | 'right') {
  const container = side === 'left' ? leftRef.value : rightRef.value;
  if (!container)
    return;

  const existing = side === 'left' ? leftView : rightView;
  if (existing)
    existing.destroy();

  const view = new EditorView({
    state: EditorState.create({
      doc: side === 'left' ? leftText.value : rightText.value,
      extensions: buildExtensions(side),
    }),
    parent: container,
  });

  if (side === 'left')
    leftView = view;
  else rightView = view;
}

/**
 * 应用差异高亮（通过 CSS class 标记差异行的行号背景）
 */
function applyDiffHighlight() {
  if (!diffResult.value)
    return;

  // 清除已有的高亮
  document.querySelectorAll('.diff-line-added, .diff-line-removed').forEach((el) => {
    el.classList.remove('diff-line-added', 'diff-line-removed');
  });

  // 高亮左侧删除行
  if (leftView) {
    for (const lineNo of diffResult.value.leftDiff) {
      try {
        const line = leftView.state.doc.line(lineNo);
        const dom = leftView.domAtPos(line.from);
        const lineEl
          = (dom.node as HTMLElement).closest?.('.cm-line')
            ?? (dom.node as HTMLElement).parentElement?.closest?.('.cm-line');
        if (lineEl)
          lineEl.classList.add('diff-line-removed');
      }
      catch {
        /* 行号越界忽略 */
      }
    }
  }

  // 高亮右侧新增行
  if (rightView) {
    for (const lineNo of diffResult.value.rightDiff) {
      try {
        const line = rightView.state.doc.line(lineNo);
        const dom = rightView.domAtPos(line.from);
        const lineEl
          = (dom.node as HTMLElement).closest?.('.cm-line')
            ?? (dom.node as HTMLElement).parentElement?.closest?.('.cm-line');
        if (lineEl)
          lineEl.classList.add('diff-line-added');
      }
      catch {
        /* 行号越界忽略 */
      }
    }
  }
}

/** 同步外部值到编辑器 */
function syncToEditor(side: 'left' | 'right', value: string) {
  const view = side === 'left' ? leftView : rightView;
  if (!view)
    return;
  const current = view.state.doc.toString();
  if (current === value)
    return;

  if (side === 'left')
    isUpdatingLeft = true;
  else isUpdatingRight = true;

  view.dispatch({ changes: { from: 0, to: current.length, insert: value } });

  if (side === 'left')
    isUpdatingLeft = false;
  else isUpdatingRight = false;
}

/** 左右互换 */
function swapTexts() {
  const tmp = leftText.value;
  leftText.value = rightText.value;
  rightText.value = tmp;
  syncToEditor('left', leftText.value);
  syncToEditor('right', rightText.value);
}

/** 清空 */
function handleClear() {
  leftText.value = '';
  rightText.value = '';
  syncToEditor('left', '');
  syncToEditor('right', '');
}

/** 复制差异结果 */
async function copyDiffResult() {
  const lines: string[] = [];
  const leftLines = leftText.value.split('\n');
  const rightLines = rightText.value.split('\n');
  const diff = diffResult.value;
  if (diff) {
    lines.push(t('textDiff.leftHeader'));
    leftLines.forEach((l, i) => {
      lines.push(`${diff.leftDiff.has(i + 1) ? '- ' : '  '}${l}`);
    });
    lines.push('');
    lines.push(t('textDiff.rightHeader'));
    rightLines.forEach((l, i) => {
      lines.push(`${diff.rightDiff.has(i + 1) ? '+ ' : '  '}${l}`);
    });
  }
  try {
    await fasty.clipboard.write(lines.join('\n'));
    copied.value = true;
    if (copyTimer)
      clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copied.value = false), 1500);
  }
  catch {
    /* 忽略 */
  }
}

/** 监听 diff 变化应用高亮 */
watch(diffResult, () => {
  nextTick(() => applyDiffHighlight());
});

/** 语言切换时重建编辑器 */
watch([language, isDark], () => {
  createEditor('left');
  createEditor('right');
  nextTick(() => applyDiffHighlight());
});

onMounted(() => {
  // 从 pluginData 恢复
  if (pluginData.leftText)
    leftText.value = pluginData.leftText;
  if (pluginData.rightText)
    rightText.value = pluginData.rightText;

  nextTick(() => {
    createEditor('left');
    createEditor('right');
    nextTick(() => applyDiffHighlight());
  });

  themeObserver = new MutationObserver(() => {
    isDark.value = document.documentElement.classList.contains('dark');
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
});

onUnmounted(() => {
  leftView?.destroy();
  rightView?.destroy();
  themeObserver?.disconnect();
  if (copyTimer)
    clearTimeout(copyTimer);
});
</script>

<template>
  <div class="text-diff">
    <!-- 工具栏 -->
    <div class="toolbar">
      <div class="toolbar-left">
        <AppSelect v-model="language" :options="languages" size="sm" />
        <button class="tool-btn" :title="$t('textDiff.swap')" @click="swapTexts">
          <ArrowLeftRight :size="14" />
        </button>
        <button
          class="tool-btn"
          :disabled="!leftText && !rightText"
          :title="$t('textDiff.copyDiff')"
          @click="copyDiffResult"
        >
          <Check v-if="copied" :size="14" class="copied-icon" />
          <Copy v-else :size="14" />
        </button>
        <button class="tool-btn" :title="$t('common.clear')" @click="handleClear">
          <Trash2 :size="14" />
        </button>
      </div>
      <div class="toolbar-right">
        <span v-if="diffStats.same && (leftText || rightText)" class="diff-badge same">
          {{ $t('textDiff.identical') }}
        </span>
        <template v-else-if="diffStats.removed > 0 || diffStats.added > 0">
          <span class="diff-badge removed">-{{ diffStats.removed }}</span>
          <span class="diff-badge added">+{{ diffStats.added }}</span>
        </template>
      </div>
    </div>

    <!-- 编辑器区域 -->
    <div class="editors-container">
      <div class="editor-panel">
        <div class="panel-label">
          {{ $t('textDiff.original') }}
        </div>
        <div ref="leftRef" class="editor-wrapper" />
      </div>
      <div class="editor-divider" />
      <div class="editor-panel">
        <div class="panel-label">
          {{ $t('textDiff.modifiedText') }}
        </div>
        <div ref="rightRef" class="editor-wrapper" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.text-diff {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
  gap: 8px;
}

.toolbar-left {
  display: flex;
  gap: 4px;
  align-items: center;
}

.toolbar-right {
  display: flex;
  gap: 4px;
  align-items: center;
}

.lang-select {
  padding: 4px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
}

.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 5px 8px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.1s ease;
}

.tool-btn:hover:not(:disabled) {
  background: var(--color-bg-secondary);
}

.tool-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.copied-icon {
  color: var(--color-success);
}

.diff-badge {
  font-size: 11px;
  font-weight: 600;
  font-family: var(--font-mono);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
}

.diff-badge.same {
  background: color-mix(in srgb, var(--color-success) 12%, transparent);
  color: var(--color-success);
}

.diff-badge.added {
  background: color-mix(in srgb, #34c759 12%, transparent);
  color: #34c759;
}

.diff-badge.removed {
  background: color-mix(in srgb, #ff3b30 12%, transparent);
  color: #ff3b30;
}

.editors-container {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.editor-panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.panel-label {
  padding: 4px 12px;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-tertiary);
  background: var(--color-bg-secondary);
  border-bottom: 1px solid var(--color-border-light);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.editor-wrapper {
  flex: 1;
  overflow: hidden;
}

.editor-wrapper :deep(.cm-editor) {
  height: 100%;
}

.editor-divider {
  width: 1px;
  background: var(--color-border);
  flex-shrink: 0;
}

/* 差异行高亮 */
:deep(.diff-line-added) {
  background-color: rgba(52, 199, 89, 0.15) !important;
}

:deep(.diff-line-removed) {
  background-color: rgba(255, 59, 48, 0.15) !important;
}
</style>
