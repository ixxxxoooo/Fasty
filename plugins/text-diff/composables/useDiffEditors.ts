// @author ixxxxoooo
// 文本对比插件 — CodeMirror 双栏编辑器的创建、同步与销毁

import type { Extension } from '@codemirror/state';
import type { Ref } from 'vue';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { onMounted, onUnmounted, ref } from 'vue';
import { getLanguageExtension } from '../textDiffUtils';

type Side = 'left' | 'right';

/** 编辑器依赖的外部状态 */
interface DiffEditorsOptions {
  leftText: Ref<string>
  rightText: Ref<string>
  language: Ref<string>
}

/** 双栏 CodeMirror 编辑器：只负责视图生命周期，文本状态由调用方持有 */
export function useDiffEditors({ leftText, rightText, language }: DiffEditorsOptions) {
  const leftRef = ref<HTMLDivElement>();
  const rightRef = ref<HTMLDivElement>();
  const isDark = ref(document.documentElement.classList.contains('dark'));
  const views: Record<Side, EditorView | null> = { left: null, right: null };
  /** 程序化写入编辑器期间，忽略 updateListener 回写，避免循环 */
  const syncing: Record<Side, boolean> = { left: false, right: false };
  let themeObserver: MutationObserver | null = null;

  function buildExtensions(side: Side): Extension[] {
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
        '&': { height: '100%', fontSize: 'var(--text-base)', fontFamily: 'var(--font-mono)' },
        '.cm-content': { padding: 'var(--space-2) 0' },
        '.cm-gutters': {
          backgroundColor: 'var(--color-bg-secondary)',
          color: 'var(--color-text-tertiary)',
          border: 'none',
          borderRight: '0.5px solid var(--color-separator)',
        },
        '.cm-scroller': { overflow: 'auto' },
      }),
      EditorView.updateListener.of((update) => {
        if (!update.docChanged || syncing[side])
          return;
        const value = update.state.doc.toString();
        if (side === 'left')
          leftText.value = value;
        else rightText.value = value;
      }),
    ];
  }

  function createEditor(side: Side): void {
    const container = side === 'left' ? leftRef.value : rightRef.value;
    if (!container)
      return;
    views[side]?.destroy();
    views[side] = new EditorView({
      state: EditorState.create({
        doc: side === 'left' ? leftText.value : rightText.value,
        extensions: buildExtensions(side),
      }),
      parent: container,
    });
  }

  /** 重建两侧编辑器（挂载 / 语言或主题变化时） */
  function mountEditors(): void {
    createEditor('left');
    createEditor('right');
  }

  function destroyEditors(): void {
    views.left?.destroy();
    views.right?.destroy();
    views.left = null;
    views.right = null;
  }

  /** 把外部修改（交换 / 清空）同步进编辑器 */
  function syncToEditor(side: Side, value: string): void {
    const view = views[side];
    if (!view)
      return;
    const current = view.state.doc.toString();
    if (current === value)
      return;
    syncing[side] = true;
    view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    syncing[side] = false;
  }

  onMounted(() => {
    themeObserver = new MutationObserver(() => {
      isDark.value = document.documentElement.classList.contains('dark');
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  });

  onUnmounted(() => {
    destroyEditors();
    themeObserver?.disconnect();
    themeObserver = null;
  });

  return { leftRef, rightRef, isDark, mountEditors, destroyEditors, syncToEditor };
}
