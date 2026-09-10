// @author ixxxxoooo
// 便签交互：焦点守护与键盘快捷键

import type { Editor } from '@tiptap/vue-3';
import type { Ref } from 'vue';
import { onMounted, onUnmounted } from 'vue';

export interface UseStickyNotesInteractionOptions {
  editor: Ref<Editor | undefined>
  focusEditor: () => void
  showHistory: Ref<boolean>
  showColorPicker: Ref<boolean>
  showSettings: Ref<boolean>
  closeHistoryDrawer: () => void
  closeAllPopovers: () => void
  createNewStickyWindow: () => Promise<void>
  toggleHistoryDrawer: () => void
  isStandalone: Ref<boolean>
  closeWindow: () => Promise<void>
}

export function useStickyNotesInteraction(options: UseStickyNotesInteractionOptions) {
  const {
    editor,
    focusEditor,
    showHistory,
    showColorPicker,
    showSettings,
    closeHistoryDrawer,
    closeAllPopovers,
    createNewStickyWindow,
    toggleHistoryDrawer,
    isStandalone,
    closeWindow,
  } = options;

  /**
   * 容器级鼠标按下事件拦截：
   * 点击便签任何空白区域时，阻止默认失焦行为，严格保持当前输入光标位置不漂移
   */
  function onContainerMouseDown(e: MouseEvent) {
    const target = e.target as HTMLElement | null;
    if (!target)
      return;

    if (
      target.closest('[data-tauri-drag-region]')
      || target.closest('.sticky-floating-bar')
      || target.closest('.floating-drag-area')
    ) {
      return;
    }

    if (
      target.closest('.color-popover')
      || target.closest('.settings-popover')
      || target.closest('.history-drawer')
      || target.closest('button')
      || target.tagName === 'INPUT'
      || target.tagName === 'TEXTAREA'
      || target.tagName === 'SELECT'
    ) {
      return;
    }

    if (target.closest('.tiptap')) {
      return;
    }

    e.preventDefault();

    if (editor.value) {
      focusEditor();
    }
  }

  function onKeydown(e: KeyboardEvent) {
    const isMeta = e.metaKey || e.ctrlKey;
    if (e.key === 'Escape') {
      if (showHistory.value) {
        closeHistoryDrawer();
        e.preventDefault();
        return;
      }
      if (showColorPicker.value || showSettings.value) {
        closeAllPopovers();
        e.preventDefault();
        return;
      }
    }
    if (isMeta && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      void createNewStickyWindow();
    }
    else if (isMeta && (e.key.toLowerCase() === 'l' || e.key.toLowerCase() === 'h')) {
      e.preventDefault();
      toggleHistoryDrawer();
    }
    else if (isMeta && e.key.toLowerCase() === 'w') {
      if (isStandalone.value) {
        e.preventDefault();
        void closeWindow();
      }
    }
  }

  function setupKeyboardListener() {
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', onKeydown);
    }
  }

  function cleanupKeyboardListener() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeydown);
    }
  }

  onMounted(() => {
    setupKeyboardListener();
  });

  onUnmounted(() => {
    cleanupKeyboardListener();
  });

  return {
    onContainerMouseDown,
    onKeydown,
  };
}

export type StickyNotesInteractionReturn = ReturnType<typeof useStickyNotesInteraction>;
