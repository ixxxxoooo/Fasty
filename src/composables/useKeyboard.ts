// @author ygw
import { onMounted, onUnmounted } from 'vue';

/** 快捷键配置 */
export interface ShortcutConfig {
  /** 按键（如 'k', 'Enter', 'Escape'） */
  key: string;
  /** 是否需要 Meta/Ctrl 键 */
  meta?: boolean;
  /** 是否需要 Shift 键 */
  shift?: boolean;
  /** 是否需要 Alt 键 */
  alt?: boolean;
  /** 回调处理函数 */
  handler: (event: KeyboardEvent) => void;
  /** 是否阻止默认行为，默认 true */
  preventDefault?: boolean;
}

/**
 * 全局键盘快捷键 composable
 * @param shortcuts 快捷键配置列表
 */
export function useKeyboard(shortcuts: ShortcutConfig[]) {
  /**
   * 键盘按下事件处理
   * @param event 键盘事件
   */
  function handleKeyDown(event: KeyboardEvent) {
    for (const shortcut of shortcuts) {
      const keyMatch =
        event.key.toLowerCase() === shortcut.key.toLowerCase() ||
        event.code.toLowerCase() === shortcut.key.toLowerCase();

      const metaMatch = shortcut.meta
        ? event.metaKey || event.ctrlKey
        : !event.metaKey && !event.ctrlKey;

      const shiftMatch = shortcut.shift ? event.shiftKey : !event.shiftKey;
      const altMatch = shortcut.alt ? event.altKey : !event.altKey;

      if (keyMatch && metaMatch && shiftMatch && altMatch) {
        if (shortcut.preventDefault !== false) {
          event.preventDefault();
        }
        shortcut.handler(event);
        return;
      }
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', handleKeyDown);
  });

  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeyDown);
  });
}

/**
 * 判断是否为 Mac 平台
 * @returns 是否为 Mac
 */
export function isMac(): boolean {
  return navigator.platform.toUpperCase().includes('MAC');
}

/**
 * 格式化快捷键显示文本
 * @param shortcut 快捷键字符串，如 'meta+k'
 * @returns 格式化后的显示文本
 */
export function formatShortcut(shortcut: string): string {
  const parts = shortcut.split('+');
  return parts
    .map((part) => {
      switch (part.toLowerCase()) {
        case 'meta':
        case 'cmd':
          return isMac() ? '⌘' : 'Ctrl';
        case 'shift':
          return '⇧';
        case 'alt':
          return isMac() ? '⌥' : 'Alt';
        case 'enter':
          return '↵';
        case 'escape':
          return 'Esc';
        default:
          return part.toUpperCase();
      }
    })
    .join('');
}
