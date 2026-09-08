// @author ixxxxoooo
// 全局键盘快捷键管理 composable
import { onActivated, onDeactivated, onMounted, onUnmounted } from 'vue';

/** 快捷键配置 */
export interface ShortcutConfig {
  /** 按键（如 'k', 'Enter', 'Escape', 'ArrowDown'） */
  key: string
  /** 是否需要 Meta(⌘)/Ctrl 键 */
  meta?: boolean
  /** 是否需要 Shift 键 */
  shift?: boolean
  /** 是否需要 Alt 键 */
  alt?: boolean
  /** 回调处理函数 */
  handler: (event: KeyboardEvent) => void
  /** 是否阻止默认行为，默认 true */
  preventDefault?: boolean
  /**
   * 当焦点在输入框/文本域/编辑器内时是否仍然触发
   * 默认 false — 输入框内只触发带 meta 修饰的快捷键
   * Escape 等系统级快捷键应设为 true
   */
  fireInInput?: boolean
  /**
   * 条件跳过：返回 true 时该快捷键不处理
   * 事件可继续传播给其他监听
   */
  skipWhen?: () => boolean
}

/**
 * 判断元素是否为代码编辑器内部元素（如 CodeMirror）
 * @param el 目标元素
 * @returns 是否在编辑器内
 */
function isInCodeEditor(el: HTMLElement | null): boolean {
  if (!el || typeof el.closest !== 'function')
    return false;
  return !!el.closest('.cm-editor');
}

/**
 * 判断元素是否为可输入元素
 * @param el 目标元素
 * @returns 是否为输入元素
 */
function isInputElement(el: HTMLElement | null): boolean {
  if (!el)
    return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable || isInCodeEditor(el);
}

/**
 * 全局键盘快捷键 composable
 *
 * 使用冒泡阶段监听，不干扰 CodeMirror 等第三方编辑器的内部键盘处理。
 * 只对匹配的快捷键调用 preventDefault，不调用 stopPropagation（避免阻断事件链）。
 * 原生适配 Vue KeepAlive：组件切出后台（deactivated）时彻底注销监听，防止干扰子页面与插件。
 *
 * @param shortcuts 快捷键配置列表
 */
export function useKeyboard(shortcuts: ShortcutConfig[]) {
  let isActive = true;

  /**
   * 键盘按下事件处理
   * @param event 键盘事件
   */
  function handleKeyDown(event: KeyboardEvent) {
    if (!isActive)
      return;

    const target = event.target as HTMLElement;
    const inInput = isInputElement(target);
    const inEditor = isInCodeEditor(target);

    for (const shortcut of shortcuts) {
      // 按键匹配（大小写不敏感）
      if (event.key.toLowerCase() !== shortcut.key.toLowerCase())
        continue;

      // 修饰键精确匹配
      const wantMeta = !!shortcut.meta;
      const wantShift = !!shortcut.shift;
      const wantAlt = !!shortcut.alt;
      const hasMeta = event.metaKey || event.ctrlKey;

      if (wantMeta !== hasMeta)
        continue;
      if (wantShift !== event.shiftKey)
        continue;
      if (wantAlt !== event.altKey)
        continue;

      // 条件跳过
      if (shortcut.skipWhen?.())
        continue;

      // 编辑器内：只允许带 meta 修饰的快捷键通过
      // 其他按键（方向键、Enter、字母等）必须交给编辑器处理
      if (inEditor && !wantMeta && !shortcut.fireInInput)
        continue;

      // 普通输入框内：非 meta 快捷键仅在 fireInInput=true 时触发
      if (inInput && !inEditor && !wantMeta && !shortcut.fireInInput)
        continue;

      // 匹配成功 — 执行
      if (shortcut.preventDefault !== false) {
        event.preventDefault();
      }
      shortcut.handler(event);
      return; // 只执行第一个匹配的快捷键
    }
  }

  onMounted(() => {
    isActive = true;
    // 冒泡阶段监听，让 CodeMirror 等组件先处理键盘事件
    window.addEventListener('keydown', handleKeyDown, false);
  });

  onUnmounted(() => {
    isActive = false;
    window.removeEventListener('keydown', handleKeyDown, false);
  });

  // 支持 KeepAlive 缓存组件：离开视口时卸载并静默，返回时重新绑定
  onActivated(() => {
    isActive = true;
    window.removeEventListener('keydown', handleKeyDown, false);
    window.addEventListener('keydown', handleKeyDown, false);
  });

  onDeactivated(() => {
    isActive = false;
    window.removeEventListener('keydown', handleKeyDown, false);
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
      const lower = part.toLowerCase();
      switch (lower) {
        case 'meta':
        case 'cmd':
        case 'command':
        case 'super':
        case 'commandorcontrol':
        case 'cmdorctrl':
          return isMac() ? '⌘' : 'Ctrl';
        case 'ctrl':
        case 'control':
          return isMac() ? '⌃' : 'Ctrl';
        case 'alt':
        case 'option':
          return isMac() ? '⌥' : 'Alt';
        case 'shift':
          return '⇧';
        case 'enter':
        case 'return':
          return '↵';
        case 'escape':
        case 'esc':
          return 'Esc';
        case 'space':
          return '␣';
        case 'tab':
          return '⇥';
        case 'backspace':
          return '⌫';
        case 'delete':
          return '⌦';
        case 'up':
        case 'arrowup':
          return '↑';
        case 'down':
        case 'arrowdown':
          return '↓';
        case 'left':
        case 'arrowleft':
          return '←';
        case 'right':
        case 'arrowright':
          return '→';
        case 'home':
          return 'Home';
        case 'end':
          return 'End';
        case 'pageup':
          return 'PgUp';
        case 'pagedown':
          return 'PgDn';
        case 'insert':
          return 'Ins';
        default:
          return formatCodeKey(part);
      }
    })
    .join('');
}

/**
 * 格式化规范化键盘码（如 KeyK → K, Digit1 → 1）
 * @param code 键盘码
 * @returns 显示文本
 */
function formatCodeKey(code: string): string {
  if (/^Key[A-Z]$/i.test(code)) {
    return code.slice(3).toUpperCase();
  }
  if (/^Digit\d$/.test(code)) {
    return code.slice(5);
  }
  if (/^F\d{1,2}$/i.test(code)) {
    return code.toUpperCase();
  }
  const codeMap: Record<string, string> = {
    Space: '␣',
    Enter: '↵',
    Escape: 'Esc',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\',
    Semicolon: ';',
    Equal: '=',
    Minus: '-',
    Backquote: '`',
    BracketLeft: '[',
    BracketRight: ']',
    Quote: '\'',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
  };
  return codeMap[code] ?? code.toUpperCase();
}
