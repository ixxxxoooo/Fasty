// @author ixxxxoooo
// TipTap 编辑器集成：Markdown 导入导出与实例生命周期管理

import type { ComputedRef } from 'vue';
import type { StickyNoteItem } from '../constants';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import { useEditor } from '@tiptap/vue-3';
import Turndown from 'turndown';
import { nextTick, onUnmounted } from 'vue';
import { getMarkdownIt } from '@/composables/useMarkdown';

export interface UseStickyNotesEditorOptions {
  currentNote: ComputedRef<StickyNoteItem | undefined>
  saveAllData: (shouldBroadcast?: boolean) => Promise<void>
  placeholder: string
}

export function useStickyNotesEditor(options: UseStickyNotesEditorOptions) {
  const { currentNote, saveAllData, placeholder } = options;

  const md = getMarkdownIt();
  const turndown = new Turndown({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
  let applyingExternal = false;

  function renderMd(content: string): string {
    return content ? md.render(content) : '';
  }

  function syncFromEditor(ed: { getHTML: () => string }) {
    if (applyingExternal || !currentNote.value)
      return;
    const html = ed.getHTML() || '';
    currentNote.value.content = turndown.turndown(html);
    currentNote.value.updatedAt = Date.now();
    void saveAllData();
  }

  const editor = useEditor({
    content: '',
    autofocus: 'end',
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder,
      }),
    ],
    onUpdate: ({ editor: ed }) => syncFromEditor(ed),
  });

  function applyNoteToEditor(note?: StickyNoteItem) {
    if (!editor.value || !note)
      return;
    applyingExternal = true;
    editor.value.commands.setContent(renderMd(note.content));
    applyingExternal = false;
    nextTick(() => {
      editor.value?.commands.focus('end');
    });
  }

  function focusEditor() {
    editor.value?.commands.focus();
  }

  onUnmounted(() => {
    editor.value?.destroy();
  });

  return {
    editor,
    applyNoteToEditor,
    focusEditor,
  };
}

export type StickyNotesEditorReturn = ReturnType<typeof useStickyNotesEditor>;
