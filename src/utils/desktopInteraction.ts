// @author ixxxxoooo
// macOS 原生桌面交互管理
// 1. 无论开发环境还是生产环境，彻底禁用 WebView 默认右键菜单（Reload, Inspect, View Source 等）
// 2. 禁用浏览器默认刷新与调试快捷键（Cmd+R, F5, Cmd+Option+I 等），彻底消除网页套壳感
// 3. 保留并放行标准编辑快捷键（Cmd/Ctrl+C, Cmd/Ctrl+V, Cmd/Ctrl+A, Cmd/Ctrl+X, Cmd/Ctrl+Z）
import { handleAppContextMenu } from '@/composables/useAppContextMenu';

/**
 * 判断按键是否属于被禁止的浏览器默认行为快捷键
 *
 * @param e 键盘事件
 * @returns 是否需要阻止
 */
export function isForbiddenDesktopKey(e: KeyboardEvent): boolean {
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();

  // 1. 刷新快捷键: Cmd+R / Ctrl+R / F5
  if ((mod && key === 'r') || e.key === 'F5') {
    return true;
  }

  // 2. 开发者工具 / 审查元素 / 控制台:
  // macOS: Cmd + Option + I / J / C
  // Windows/Linux: Ctrl + Shift + I / J / C 或 F12
  if (
    (mod && e.altKey && ['i', 'j', 'c'].includes(key)) ||
    (e.ctrlKey && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
    e.key === 'F12'
  ) {
    return true;
  }

  // 3. 查看网页源码: Cmd+U / Ctrl+U
  if (mod && key === 'u') {
    return true;
  }

  // 4. 非输入框中的 Backspace 返回上一页
  if (e.key === 'Backspace') {
    const target = e.target as HTMLElement | null;
    const inInput = target?.closest(
      'input, textarea, [contenteditable="true"], .cm-editor',
    );
    if (!inInput) {
      return true;
    }
  }

  // 5. 浏览器页面历史前进/后退快捷键: Cmd+[ / Cmd+] / Alt+Left / Alt+Right
  if (
    (mod && (e.key === '[' || e.key === ']')) ||
    (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))
  ) {
    const target = e.target as HTMLElement | null;
    const inInput = target?.closest(
      'input, textarea, [contenteditable="true"], .cm-editor',
    );
    if (!inInput) {
      return true;
    }
  }

  return false;
}

/**
 * 初始化桌面原生交互机制
 */
export function setupDesktopInteraction(): void {
  // 1. 禁用所有原生 WebView 默认右键菜单（开发环境和生产环境完全一致）
  // 采用捕获阶段，确保先于任何内部子元素阻止原生右键菜单
  window.addEventListener(
    'contextmenu',
    (e: MouseEvent) => {
      e.preventDefault();
      handleAppContextMenu(e);
    },
    true,
  );

  // 2. 捕获并阻止浏览器默认刷新与调试快捷键
  window.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      if (isForbiddenDesktopKey(e)) {
        e.preventDefault();
      }
    },
    true,
  );
}
