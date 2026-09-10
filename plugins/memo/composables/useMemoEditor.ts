// @author ixxxxoooo
// TipTap 编辑器集成：Markdown 双向转换与笔记切换同步

import type { ComputedRef, Ref } from 'vue';
import type { MemoNote } from '../types';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import { useEditor } from '@tiptap/vue-3';
import { onBeforeUnmount, watch } from 'vue';
import { getMarkdownIt } from '@/composables/useMarkdown';
import { createDeferredMarkdown } from '@/utils/deferredMarkdown';

export interface UseMemoEditorOptions {
  activeNote: ComputedRef<MemoNote | null>
  activeId: Ref<string | null>
  touchNote: (note: MemoNote) => void
  saveDataNow: () => Promise<void>
  clearAutoSaveDebounceTimer: () => void
  contentPlaceholder: string
}

export function useMemoEditor(options: UseMemoEditorOptions) {
  const { activeNote, activeId, touchNote, contentPlaceholder } = options;

  const md = getMarkdownIt();
  let disposed = false;
  let applyingExternal = false;

  /** 渲染 markdown 为 HTML（供编辑器初始/切换展示） */
  function renderMd(content: string): string {
    return content ? md.render(content) : '';
  }

  /** 编辑器内容同步回当前笔记（存为 Markdown） */
  const conversion = createDeferredMarkdown<MemoNote>((note, markdown) => {
    note.content = markdown;
    touchNote(note);
    if (disposed) {
      options.clearAutoSaveDebounceTimer();
      void options.saveDataNow();
    }
  });
  function syncFromEditor(ed: { getHTML: () => string }): void {
    if (applyingExternal || !activeNote.value)
      return;
    conversion.schedule(activeNote.value, ed);
  }
  onBeforeUnmount(() => {
    disposed = true;
    conversion.dispose();
  });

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
    conversion.flush();
  }

  /** 将当前选中笔记内容推入编辑器（切换笔记时） */
  function applyNoteToEditor(note: MemoNote | null): void {
    if (!note || !editor.value)
      return;
    conversion.flush();
    applyingExternal = true;
    editor.value.commands.setContent(renderMd(note.content));
    applyingExternal = false;
  }

  /** 选中笔记切换时同步编辑器内容 */
  watch(activeId, () => applyNoteToEditor(activeNote.value));

  function destroyEditor(): void {
    conversion.flush();
    disposed = true;
    conversion.dispose();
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
