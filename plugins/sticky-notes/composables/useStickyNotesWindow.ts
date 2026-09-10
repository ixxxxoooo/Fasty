// @author ixxxxoooo
// Tauri 窗口管理：分离窗口创建/关闭、置顶与独立窗口初始化

import type { ComputedRef, Ref } from 'vue';
import type { StickyNoteItem, StickyNoteSettings } from '../constants';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { logger } from '@/utils/logger';
import { getNextRandomColor } from '../constants';

export interface UseStickyNotesWindowOptions {
  allNotes: Ref<Record<string, StickyNoteItem>>
  currentNoteId: Ref<string>
  currentNote: ComputedRef<StickyNoteItem | undefined>
  settings: Ref<StickyNoteSettings>
  showHistory: Ref<boolean>
  saveAllData: (shouldBroadcast?: boolean, lastActiveIdOverride?: string) => Promise<void>
  applyNoteToEditor: (note?: StickyNoteItem) => void
}

export function useStickyNotesWindow(options: UseStickyNotesWindowOptions) {
  const { allNotes, currentNoteId, currentNote, settings, showHistory, saveAllData, applyNoteToEditor } = options;

  const { t } = useI18n();
  const isPinned = ref(true);
  const isStandalone = ref(false);

  async function createStickyWindow(url: string) {
    const { getCurrentWebviewWindow, WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const { Effect, EffectState } = await import('@tauri-apps/api/window');
    const curWin = getCurrentWebviewWindow();
    const sf = await curWin.scaleFactor();
    const pos = await curWin.outerPosition();
    const logicalX = Math.round(pos.x / sf) + 26;
    const logicalY = Math.round(pos.y / sf) + 26;

    const label = `plugin-sticky-notes-${Date.now()}`;

    const win = new WebviewWindow(label, {
      url,
      title: t('stickyNotes.title'),
      width: 320,
      height: 340,
      minWidth: 240,
      minHeight: 220,
      x: logicalX,
      y: logicalY,
      decorations: false,
      transparent: true,
      shadow: true,
      resizable: true,
      alwaysOnTop: isPinned.value,
      visible: false,
      windowEffects: {
        effects: [Effect.HudWindow],
        radius: 12,
        state: EffectState.Active,
      },
    });

    win.once('tauri://created', () => {
      setTimeout(() => {
        void win.show().then(() => win.setFocus());
      }, 100);
    });
  }

  async function createNewStickyWindow() {
    const currentId = currentNote.value?.colorId || 'yellow';
    const nextColor = getNextRandomColor(currentId);
    const now = Date.now();
    const newId = `note-${now}-${Math.random().toString(36).slice(2, 6)}`;

    const newNote: StickyNoteItem = {
      id: newId,
      content: '',
      colorId: nextColor,
      createdAt: now,
      updatedAt: now,
    };

    allNotes.value[newId] = newNote;
    // lastActiveId 写入新便签，供新窗在 query 丢失时仍能落到正确条目与随机色
    await saveAllData(true, newId);
    showHistory.value = false;

    try {
      // 携带最新 stickyNotes，避免新窗 loadPluginData 读到防抖未刷完的陈旧 SQLite
      const dataPayload = encodeURIComponent(
        JSON.stringify({
          stickyNotes: {
            notes: allNotes.value,
            lastActiveId: newId,
          },
        }),
      );
      const pluginUrl = `/#/plugin/sticky-notes?noteId=${encodeURIComponent(newId)}&color=${encodeURIComponent(nextColor)}&blank=1&manage=1&data=${dataPayload}`;
      await createStickyWindow(pluginUrl);
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '创建独立窗口失败，回退到当前窗口', e);
      currentNoteId.value = newId;
      applyNoteToEditor(newNote);
    }
  }

  async function openNoteInNewWindow(noteId: string) {
    const targetNote = allNotes.value[noteId];
    if (!targetNote)
      return;
    try {
      const pluginUrl = `/#/plugin/sticky-notes?noteId=${encodeURIComponent(noteId)}&manage=1`;
      await createStickyWindow(pluginUrl);
      showHistory.value = false;
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '在新窗口打开便签失败，回退到当前窗口', e);
      currentNoteId.value = noteId;
      applyNoteToEditor(allNotes.value[noteId]);
    }
  }

  async function togglePin() {
    isPinned.value = !isPinned.value;
    try {
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const win = getCurrentWebviewWindow();
      await win.setAlwaysOnTop(isPinned.value);
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '切换置顶失败', e);
    }
  }

  async function closeWindow() {
    try {
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const win = getCurrentWebviewWindow();
      await win.close();
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '关闭窗口失败', e);
    }
  }

  async function initStandaloneWindow() {
    try {
      const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
      const win = getCurrentWebviewWindow();
      isStandalone.value = win.label !== 'launcher';
      if (isStandalone.value && settings.value.defaultAlwaysOnTop) {
        isPinned.value = true;
        await win.setAlwaysOnTop(true);
      }
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '初始化独立窗口失败', e);
      isStandalone.value = false;
    }
  }

  return {
    isPinned,
    isStandalone,
    createNewStickyWindow,
    openNoteInNewWindow,
    togglePin,
    closeWindow,
    initStandaloneWindow,
  };
}

export type StickyNotesWindowReturn = ReturnType<typeof useStickyNotesWindow>;
