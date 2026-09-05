// @author ygw
// 全局键盘快捷键管理 composable
import { onMounted, onUnmounted } from 'vue';

/** 快捷键配置 */
export interface ShortcutConfig {
  /** 按键（如 'k', 'Enter', 'Escape', 'ArrowDown'） */
  key: string;
  /** 是否需要 Meta(⌘)/Ctrl 键 */
  meta?: boolean;
  /** 是否需要 Shift 键 */
  shift?: boolean;
  /** 是否需要 Alt 键 */
  alt?: boolean;
  /** 回调处理函数 */
  handler: (event: KeyboardEvent) => void;
  /** 是否阻止默认行为，默认 true */
  preventDefault?: boolean;
  /**
   * 当焦点在输入框内时是否仍然触发
   * 默认 false（输入框内不触发，除非明确设置）
   * 对于 Escape 等系统级快捷键应设为 true
   */
  fireInInput?: boolean;
  /**
   * 条件跳过：返回 true 时该快捷键完全不处理
   * （不 preventDefault / 不 stopPropagation，事件可继续冒泡）
   * 用于与其他组件的键盘监听（如 ActionPanel）避免冲突
   */
  skipWhen?: () => boolean;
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
    const target = event.target as HTMLElement;
    const isInInput =
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable;

    for (const shortcut of shortcuts) {
      const keyMatch = event.key.toLowerCase() === shortcut.key.toLowerCase();

      // 修饰键匹配：设置了 meta 则要求按下；未设置则不强制要求（但不阻止）
      const metaMatch = shortcut.meta
        ? event.metaKey || event.ctrlKey
        : !(event.metaKey || event.ctrlKey);

      const shiftMatch = shortcut.shift ? event.shiftKey : !event.shiftKey;
      const altMatch = shortcut.alt ? event.altKey : !event.altKey;

      if (keyMatch && metaMatch && shiftMatch && altMatch) {
        // 如果焦点在输入框内，且该快捷键没有标记 fireInInput，则跳过
        if (isInInput && !shortcut.fireInInput && !shortcut.meta) {
          continue;
        }

        // 条件跳过：不拦截事件，交由其他监听处理
        if (shortcut.skipWhen?.()) {
          continue;
        }

        if (shortcut.preventDefault !== false) {
          event.preventDefault();
          event.stopPropagation();
        }
        shortcut.handler(event);
        return;
      }
    }
  }

  onMounted(() => {
    window.addEventListener('keydown', handleKeyDown, true);
  });

  onUnmounted(() => {
    window.removeEventListener('keydown', handleKeyDown, true);
  });
}

/**
 * 判断是否为 Mac 平台
 * @returns 是否为 Mac
 */
export function isMac(): boolean {
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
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
        case 'space':
          return '␣';
        default:
          return part.toUpperCase();
      }
    })
    .join('');
}
