// @author ixxxxoooo
// TipTap 编辑器集成：Markdown 双向转换与笔记切换同步

import type { ComputedRef, Ref } from 'vue';
import type { MemoNote } from '../types';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import { useEditor } from '@tiptap/vue-3';
import Turndown from 'turndown';
import { watch } from 'vue';
import { getMarkdownIt } from '@/composables/useMarkdown';
import { logger } from '@/utils/logger';

export interface UseMemoEditorOptions {
  activeNote: ComputedRef<MemoNote | null>
  activeId: Ref<string | null>
  touchNote: (note: MemoNote) => void
  contentPlaceholder: string
}

export function useMemoEditor(options: UseMemoEditorOptions) {
  const { activeNote, activeId, touchNote, contentPlaceholder } = options;

  const md = getMarkdownIt();
  const turndown = new Turndown({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
  let applyingExternal = false;

  /** 渲染 markdown 为 HTML（供编辑器初始/切换展示） */
  function renderMd(content: string): string {
    return content ? md.render(content) : '';
  }

  /** 编辑器内容同步回当前笔记（存为 Markdown） */
  function syncFromEditor(ed: { getHTML: () => string }): void {
    if (applyingExternal)
      return;
    const note = activeNote.value;
    if (!note)
      return;
    note.content = turndown.turndown(ed.getHTML() || '');
    touchNote(note);
  }

  /** WYSIWYG 编辑器（Tiptap：支持 Markdown 快捷输入与快捷键，无需常驻工具栏） */
  const editor = useEditor({
    content: '',
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({ placeholder: contentPlaceholder }),
    ],
    onUpdate: ({ editor: ed }) => syncFromEditor(ed),
  });

  /** 强制提取当前 Tiptap 编辑器最新内容同步至当前笔记（切换/失焦/关闭前必须调用） */
  function flushCurrentEditorToNote(): void {
    if (applyingExternal || !editor.value)
      return;
    const note = activeNote.value;
    if (!note)
      return;
    try {
      const html = editor.value.getHTML();
      if (html !== undefined && html !== null) {
        note.content = turndown.turndown(html);
      }
    }
    catch (e: unknown) {
      logger.warn('memo', 'HTML 转 Markdown 失败', e);
    }
  }

  /** 将当前选中笔记内容推入编辑器（切换笔记时） */
  function applyNoteToEditor(note: MemoNote | null): void {
    if (!note || !editor.value)
      return;
    applyingExternal = true;
    editor.value.commands.setContent(renderMd(note.content));
    applyingExternal = false;
  }

  /** 选中笔记切换时同步编辑器内容 */
  watch(activeId, () => applyNoteToEditor(activeNote.value));

  function destroyEditor(): void {
    editor.value?.destroy();
  }

  return {
    editor,
    flushCurrentEditorToNote,
    applyNoteToEditor,
    destroyEditor,
  };
}

export type MemoEditorReturn = ReturnType<typeof useMemoEditor>;
