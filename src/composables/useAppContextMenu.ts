// @author ixxxxoooo
// 全局应用右键上下文菜单状态管理与智能上下文识别器

import type { Component } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { CheckSquare, ClipboardPaste, Copy, ExternalLink, Link, Scissors } from 'lucide-vue-next';
import { markRaw, ref } from 'vue';
import i18n from '@/locales';
import { logger } from '@/utils/logger';

/** 菜单项定义 */
export interface AppContextMenuItem {
  id?: string
  label?: string
  shortcut?: string
  icon?: Component
  disabled?: boolean
  separator?: boolean
  action?: () => void | Promise<void>
}

/** 菜单全局状态 */
export const isMenuVisible = ref(false);
export const menuPosition = ref({ x: 0, y: 0 });
export const menuItems = ref<AppContextMenuItem[]>([]);

/** 翻译简写 */
function t(key: string): string {
  return (i18n.global.t as (k: string) => string)(key);
}

/** 写入剪贴板 */
export async function writeClipboardText(text: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
    else {
      await invoke('write_to_clipboard', { text });
    }
  }
  catch (e: unknown) {
    logger.debug('contextMenu', 'Clipboard API 写入失败，尝试 Tauri 降级', e);
    try {
      await invoke('write_to_clipboard', { text });
    }
    catch (fallbackErr: unknown) {
      logger.debug('contextMenu', 'Tauri 写入剪贴板失败，降级 execCommand', fallbackErr);
      // 降级使用 textarea + execCommand
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
  }
}

/** 读取剪贴板 */
export async function readClipboardText(): Promise<string> {
  try {
    if (navigator.clipboard?.readText) {
      return await navigator.clipboard.readText();
    }
    const history = await invoke<Array<{ content: string }>>('get_clipboard_history', {
      limit: 1,
    });
    return history?.[0]?.content || '';
  }
  catch (e: unknown) {
    logger.debug('contextMenu', '读取剪贴板失败', e);
    return '';
  }
}

/** 打开外部链接 */
export async function openExternalUrl(url: string): Promise<void> {
  if (!url)
    return;
  try {
    await invoke('shell_open_url', { url });
  }
  catch (e: unknown) {
    logger.debug('contextMenu', 'Tauri 打开链接失败，降级 window.open', e);
    window.open(url, '_blank');
  }
}

/** 关闭上下文菜单 */
export function closeContextMenu(): void {
  isMenuVisible.value = false;
  menuItems.value = [];
}

/**
 * 智能识别右键上下文并生成菜单项
 *
 * @param e 鼠标右键事件
 * @returns 菜单项数组，若为 null 或空数组则表示该区域不需要弹出菜单（普通 UI 保持静默）
 */
export function inspectContextMenu(e: MouseEvent): AppContextMenuItem[] | null {
  const target = e.target as HTMLElement | null;
  if (!target)
    return null;

  const items: AppContextMenuItem[] = [];

  // 1. 判断是否处于输入框/文本域/富文本编辑器内
  const inputEl = target.closest(
    'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, [contenteditable="true"], .cm-editor',
  ) as HTMLElement | null;

  if (inputEl) {
    const isInputElement = inputEl.tagName === 'INPUT' || inputEl.tagName === 'TEXTAREA';
    const isReadOnly = (inputEl as HTMLInputElement).readOnly || (inputEl as HTMLInputElement).disabled;

    let selectedText = '';
    let hasSelection = false;

    if (isInputElement) {
      const field = inputEl as HTMLInputElement | HTMLTextAreaElement;
      const start = field.selectionStart ?? 0;
      const end = field.selectionEnd ?? 0;
      if (end > start) {
        selectedText = field.value.substring(start, end);
        hasSelection = true;
      }
    }
    else {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) {
        selectedText = sel.toString();
        hasSelection = selectedText.length > 0;
      }
    }

    // 可编辑输入框具有剪切能力
    if (!isReadOnly && hasSelection) {
      items.push({
        id: 'cut',
        label: t('contextMenu.cut'),
        shortcut: '⌘X',
        icon: markRaw(Scissors),
        action: async () => {
          if (isInputElement) {
            const field = inputEl as HTMLInputElement | HTMLTextAreaElement;
            const start = field.selectionStart ?? 0;
            const end = field.selectionEnd ?? 0;
            await writeClipboardText(selectedText);
            const val = field.value;
            field.value = val.substring(0, start) + val.substring(end);
            field.setSelectionRange(start, start);
            field.dispatchEvent(new Event('input', { bubbles: true }));
            field.dispatchEvent(new Event('change', { bubbles: true }));
          }
          else {
            await writeClipboardText(selectedText);
            document.execCommand('delete');
          }
        },
      });
    }

    // 复制
    if (hasSelection) {
      items.push({
        id: 'copy',
        label: t('contextMenu.copy'),
        shortcut: '⌘C',
        icon: markRaw(Copy),
        action: async () => {
          await writeClipboardText(selectedText);
        },
      });
    }

    // 粘贴
    if (!isReadOnly) {
      items.push({
        id: 'paste',
        label: t('contextMenu.paste'),
        shortcut: '⌘V',
        icon: markRaw(ClipboardPaste),
        action: async () => {
          const text = await readClipboardText();
          if (!text)
            return;
          if (isInputElement) {
            const field = inputEl as HTMLInputElement | HTMLTextAreaElement;
            const start = field.selectionStart ?? 0;
            const end = field.selectionEnd ?? 0;
            const val = field.value;
            field.value = val.substring(0, start) + text + val.substring(end);
            const newPos = start + text.length;
            field.setSelectionRange(newPos, newPos);
            field.dispatchEvent(new Event('input', { bubbles: true }));
            field.dispatchEvent(new Event('change', { bubbles: true }));
          }
          else {
            document.execCommand('insertText', false, text);
          }
        },
      });
    }

    // 分隔线与全选
    if (items.length > 0) {
      items.push({ separator: true });
    }

    items.push({
      id: 'selectAll',
      label: t('contextMenu.selectAll'),
      shortcut: '⌘A',
      icon: markRaw(CheckSquare),
      action: () => {
        if (isInputElement) {
          (inputEl as HTMLInputElement | HTMLTextAreaElement).select();
        }
        else {
          const sel = window.getSelection();
          if (sel) {
            sel.selectAllChildren(inputEl);
          }
        }
      },
    });

    return items;
  }

  // 2. 判断是否处于超链接内或带有 URL
  const linkEl = target.closest('a[href], [data-url]') as HTMLElement | null;
  const href = linkEl?.getAttribute('href') || linkEl?.getAttribute('data-url') || '';

  // 检查页面是否有主动选中的文本
  const windowSelection = window.getSelection();
  const rawSelectedText = windowSelection ? windowSelection.toString().trim() : '';

  if (linkEl && href && !href.startsWith('javascript:')) {
    if (rawSelectedText) {
      items.push({
        id: 'copy',
        label: t('contextMenu.copy'),
        shortcut: '⌘C',
        icon: markRaw(Copy),
        action: async () => {
          await writeClipboardText(rawSelectedText);
        },
      });
      items.push({ separator: true });
    }

    items.push({
      id: 'openLink',
      label: t('contextMenu.openLink'),
      icon: markRaw(ExternalLink),
      action: () => openExternalUrl(href),
    });

    items.push({
      id: 'copyLink',
      label: t('contextMenu.copyLink'),
      icon: markRaw(Link),
      action: async () => {
        await writeClipboardText(href);
      },
    });

    return items;
  }

  // 3. 选区文本或数据呈现容器（SQL, JSON, 日志, 代码, 错误信息, 路径, ID 等）
  if (rawSelectedText.length > 0) {
    items.push({
      id: 'copy',
      label: t('contextMenu.copy'),
      shortcut: '⌘C',
      icon: markRaw(Copy),
      action: async () => {
        await writeClipboardText(rawSelectedText);
      },
    });

    // 如果选区在一个明确的容器内，提供全选该容器
    const container = target.closest(
      'pre, code, .selectable, .select-text, .allow-select, [data-selectable], .code-block, .json-viewer, .json-content, .sql-content, .log-viewer, .log-content, .log-item, .error-message, .ai-message-bubble, .ai-markdown, .memo-content',
    ) as HTMLElement | null;

    if (container) {
      items.push({
        id: 'selectAll',
        label: t('contextMenu.selectAll'),
        shortcut: '⌘A',
        icon: markRaw(CheckSquare),
        action: () => {
          const sel = window.getSelection();
          if (sel) {
            sel.selectAllChildren(container);
          }
        },
      });
    }

    return items;
  }

  // 4. 用户右键点击了数据容器，但当前未主动划选（点击即可复制整块或全选）
  const dataContainer = target.closest(
    'pre, code, .code-block, .json-viewer, .json-content, .sql-content, .log-viewer, .log-content, .log-item, .error-message, .error-detail, .stack-trace, .selectable-id, .file-path, .url-link, .copyable-text, .ai-markdown pre, [data-selectable]',
  ) as HTMLElement | null;

  if (dataContainer) {
    const textContent = (dataContainer.textContent || '').trim();
    if (textContent.length > 0) {
      items.push({
        id: 'copy',
        label: t('contextMenu.copy'),
        shortcut: '⌘C',
        icon: markRaw(Copy),
        action: async () => {
          await writeClipboardText(textContent);
        },
      });

      items.push({
        id: 'selectAll',
        label: t('contextMenu.selectAll'),
        shortcut: '⌘A',
        icon: markRaw(CheckSquare),
        action: () => {
          const sel = window.getSelection();
          if (sel) {
            sel.selectAllChildren(dataContainer);
          }
        },
      });

      return items;
    }
  }

  // 5. 普通 UI 区域：完全不展示任何菜单（返回 null，保持静默）
  return null;
}

/**
 * 弹出上下文菜单处理函数（被全局右键拦截器调用）
 *
 * @param e 鼠标事件
 */
export function handleAppContextMenu(e: MouseEvent): void {
  const items = inspectContextMenu(e);

  if (!items || items.length === 0) {
    closeContextMenu();
    return;
  }

  menuItems.value = items;
  menuPosition.value = {
    x: e.clientX,
    y: e.clientY,
  };
  isMenuVisible.value = true;
}
