// @author ixxxxoooo
// 键盘快捷键与窗口失焦/可见性变更时的即时保存

import type { Ref } from 'vue';
import { onMounted, onUnmounted } from 'vue';

export interface UseMemoKeyboardOptions {
  isDirty: Ref<boolean>
  saveDataNow: () => Promise<void>
}

export function useMemoKeyboard(options: UseMemoKeyboardOptions) {
  const { isDirty, saveDataNow } = options;

  /** 快捷键 Cmd+S / Ctrl+S 立即手动保存 */
  function handleKeydown(e: KeyboardEvent): void {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      e.stopPropagation();
      void saveDataNow();
    }
  }

  /** 窗口失焦时立即提交保存 */
  function handleWindowBlur(): void {
    if (isDirty.value) {
      void saveDataNow();
    }
  }

  /** 页面可见性变更（隐藏或切换标签时立即提交） */
  function handleVisibilityChange(): void {
    if (document.hidden && isDirty.value) {
      void saveDataNow();
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', handleKeydown);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
  });

  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeydown);
    window.removeEventListener('blur', handleWindowBlur);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  });

  return {
    handleKeydown,
    handleWindowBlur,
    handleVisibilityChange,
  };
}

export type MemoKeyboardReturn = ReturnType<typeof useMemoKeyboard>;
