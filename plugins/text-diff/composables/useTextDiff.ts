// @author ixxxxoooo
// 文本对比插件 — CodeMirror 双栏编辑器、差异计算与高亮

import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { computeDiffLines, getLanguageExtension } from '../textDiffUtils';

/** 插件数据共享 */
export function useTextDiff() {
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
        catch (e: unknown) {
          logger.debug('text-diff', '高亮左侧差异行失败（行号越界）', e);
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
        catch (e: unknown) {
          logger.debug('text-diff', '高亮右侧差异行失败（行号越界）', e);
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
    catch (e: unknown) {
      logger.warn('text-diff', '复制差异结果失败', e);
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

  return {
    leftText,
    rightText,
    language,
    copied,
    leftRef,
    rightRef,
    languages,
    diffStats,
    swapTexts,
    copyDiffResult,
    handleClear,
  };
}
