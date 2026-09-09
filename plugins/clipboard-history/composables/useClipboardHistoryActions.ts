// @author ixxxxoooo
// 剪贴板历史 — 操作（复制、粘贴、删除、收藏、钉到桌面）

import type { ClipboardHistoryData } from './useClipboardHistoryData';
import type { ClipboardEntry } from '@/types';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Effect, EffectState } from '@tauri-apps/api/window';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  clearClipboardHistory,
  deleteClipboardEntry,
  hideWindow,
  simulatePaste,
  toggleClipboardFavorite,
  writeImageFileToClipboard,
  writeToClipboard,
} from '@/services/tauri';
import { logger } from '@/utils/logger';
import { isImageContent, isImageFileEntry } from '../clipboardHistoryUtils';

/** 单击等待双击的间隔（ms），略高于系统默认双击阈值 */
const CLICK_DELAY_MS = 280;

export function useClipboardHistoryActions(data: ClipboardHistoryData) {
  const { t } = useI18n();
  const { entries, selectedIndex, activeCategory, loadEntries } = data;

  const copiedId = ref<number | null>(null);
  let copyTimer: ReturnType<typeof setTimeout> | null = null;
  let clickDelayTimer: ReturnType<typeof setTimeout> | null = null;

  /** 复制条目内容（写入系统剪贴板，可选跳过 UI 勾选反馈） */
  async function copyEntry(entry: ClipboardEntry, opts?: { silent?: boolean }): Promise<boolean> {
    try {
      if (isImageFileEntry(entry)) {
        await writeImageFileToClipboard(entry.content.trim());
      }
      else if (entry.content.startsWith('data:image/')) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('copy_image_to_clipboard', { data: entry.content });
      }
      else {
        await writeToClipboard(entry.content);
      }
      if (!opts?.silent) {
        copiedId.value = entry.id;
        if (copyTimer)
          clearTimeout(copyTimer);
        copyTimer = setTimeout(() => (copiedId.value = null), 1500);
      }
      logger.debug('clipboard', `已复制: ${entry.content.slice(0, 30)}...`);
      return true;
    }
    catch (e) {
      logger.error('clipboard', '复制失败', e);
      return false;
    }
  }

  /** 单击：先选中，延迟后再复制（若期间发生双击则取消复制） */
  function handleEntryClick(entry: ClipboardEntry, index: number) {
    selectedIndex.value = index;
    if (clickDelayTimer)
      clearTimeout(clickDelayTimer);
    clickDelayTimer = setTimeout(() => {
      clickDelayTimer = null;
      void copyEntry(entry);
    }, CLICK_DELAY_MS);
  }

  /** 双击填充：取消挂起的单击复制，写入剪贴板后失焦并模拟 Cmd+V */
  async function handleEntryDblClick(entry: ClipboardEntry, index: number) {
    selectedIndex.value = index;
    if (clickDelayTimer) {
      clearTimeout(clickDelayTimer);
      clickDelayTimer = null;
    }
    await pasteAndFill(entry);
  }

  /** 将条目粘贴填充到宿主应用光标处 */
  async function pasteAndFill(entry: ClipboardEntry) {
    try {
      try {
        const { getAccessibilityStatus, requestAccessibilityPermission } = await import('@/services/tauri');
        const status = await getAccessibilityStatus();
        if (!status.trusted) {
          logger.warn('clipboard', status.hint);
          await requestAccessibilityPermission();
        }
      }
      catch (e: unknown) {
        logger.debug('clipboard', '粘贴到前台应用失败（非 Tauri 环境可忽略）', e);
      }

      const ok = await copyEntry(entry, { silent: true });
      if (!ok)
        return;
      await hideWindow();
      await simulatePaste(250);
      logger.info('clipboard', `已自动填充: ${entry.content.slice(0, 30)}...`);
    }
    catch (e) {
      logger.error('clipboard', '填充失败', e);
    }
  }

  /** 删除条目 */
  async function deleteEntry(id: number) {
    try {
      await deleteClipboardEntry(id);
      entries.value = entries.value.filter(e => e.id !== id);
      if (selectedIndex.value >= entries.value.length) {
        selectedIndex.value = Math.max(0, entries.value.length - 1);
      }
    }
    catch (e) {
      logger.error('clipboard', '删除失败', e);
    }
  }

  /** 清空全部历史 */
  async function clearAll() {
    try {
      await clearClipboardHistory();
      await loadEntries();
    }
    catch (e) {
      logger.error('clipboard', '清空失败', e);
    }
  }

  /** 切换收藏 */
  async function toggleFavorite(id: number) {
    try {
      await toggleClipboardFavorite(id);
      if (activeCategory.value === 'favorites') {
        entries.value = entries.value.filter(e => e.id !== id);
      }
      else {
        const entry = entries.value.find(e => e.id === id);
        if (entry)
          entry.is_favorited = !entry.is_favorited;
      }
    }
    catch (e) {
      logger.error('clipboard', '切换收藏失败', e);
    }
  }

  /** 钉到桌面 — 创建独立透明浮窗展示内容 */
  async function pinToDesktop(entry: ClipboardEntry) {
    try {
      const label = `pin-${entry.id}-${Date.now()}`;
      const isImage = isImageContent(entry);

      let winWidth = 360;
      let winHeight = 240;

      if (isImage) {
        winWidth = 400;
        winHeight = 300;
      }
      else {
        const lineCount = entry.content.split('\n').length;
        const maxLineLen = Math.max(...entry.content.split('\n').map(l => l.length));
        winWidth = Math.min(600, Math.max(280, maxLineLen * 8 + 40));
        winHeight = Math.min(500, Math.max(120, lineCount * 22 + 60));
      }

      const dataParam = encodeURIComponent(
        JSON.stringify({
          content: entry.content,
          type: entry.content_type,
        }),
      );
      const pinUrl = `/#/pin?data=${dataParam}`;

      const win = new WebviewWindow(label, {
        url: pinUrl,
        title: t('clipboard.pinWindowTitle'),
        width: winWidth,
        height: winHeight,
        decorations: false,
        transparent: true,
        alwaysOnTop: true,
        shadow: true,
        resizable: true,
        visible: true,
        windowEffects: {
          effects: [Effect.HudWindow],
          radius: 12,
          state: EffectState.Active,
        },
      });

      win.once('tauri://error', (err) => {
        logger.error('clipboard', '钉住窗口创建失败', err);
      });

      logger.info('clipboard', `已钉到桌面: ${label}`);
    }
    catch (e) {
      logger.error('clipboard', '钉到桌面失败', e);
    }
  }

  /** 清理操作相关定时器 */
  function cleanupActionTimers() {
    if (copyTimer) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
    if (clickDelayTimer) {
      clearTimeout(clickDelayTimer);
      clickDelayTimer = null;
    }
  }

  return {
    copiedId,
    copyEntry,
    handleEntryClick,
    handleEntryDblClick,
    pasteAndFill,
    deleteEntry,
    clearAll,
    toggleFavorite,
    pinToDesktop,
    cleanupActionTimers,
  };
}
