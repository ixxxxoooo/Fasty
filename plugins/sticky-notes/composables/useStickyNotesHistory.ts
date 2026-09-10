// @author ixxxxoooo
// 历史便签抽屉：列表数据、搜索过滤、切换与删除

import type { Ref } from 'vue';
import type { StickyNoteItem } from '../constants';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { getNextRandomColor } from '../constants';

export interface UseStickyNotesHistoryOptions {
  deleteStoredNote: (id: string) => void
  allNotes: Ref<Record<string, StickyNoteItem>>
  currentNoteId: Ref<string>
  showHistory: Ref<boolean>
  saveAllData: (shouldBroadcast?: boolean) => Promise<void>
  broadcastSync: () => Promise<void>
  applyNoteToEditor: (note?: StickyNoteItem) => void
  closeOtherPopovers: () => void
}

export function useStickyNotesHistory(options: UseStickyNotesHistoryOptions) {
  const { allNotes, currentNoteId, showHistory, saveAllData, broadcastSync, applyNoteToEditor, closeOtherPopovers }
    = options;

  const { t } = useI18n();
  const searchQuery = ref('');

  function toggleHistoryDrawer() {
    showHistory.value = !showHistory.value;
    if (showHistory.value) {
      closeOtherPopovers();
      searchQuery.value = '';
    }
  }

  function closeHistoryDrawer() {
    showHistory.value = false;
  }

  const noteList = computed(() => {
    const list = Object.values(allNotes.value).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const q = searchQuery.value.trim().toLowerCase();
    if (!q)
      return list;
    return list.filter(item => (item.content || '').toLowerCase().includes(q));
  });

  function formatRelativeTime(ts: number): string {
    if (!ts)
      return '';
    const diff = Date.now() - ts;
    const minute = 60 * 1000;
    const hour = 60 * minute;
    const day = 24 * hour;
    if (diff < minute)
      return t('stickyNotes.justNow');
    if (diff < hour)
      return t('stickyNotes.minutesAgo', { m: Math.max(1, Math.floor(diff / minute)) });
    if (diff < day)
      return t('stickyNotes.hoursAgo', { h: Math.max(1, Math.floor(diff / hour)) });
    return t('stickyNotes.daysAgo', { d: Math.max(1, Math.floor(diff / day)) });
  }

  function getNoteSummary(content: string): string {
    if (!content || !content.trim())
      return t('stickyNotes.emptyPlaceholder');
    const plain = content
      .replace(/#{1,6}\s+/g, '')
      .replace(/(\*\*|__)(.*?)\1/g, '$2')
      .replace(/(\*|_)(.*?)\1/g, '$2')
      .replace(/`{1,3}(.*?)`{1,3}/g, '$1')
      .replace(/^[-*+]\s+/gm, '')
      .replace(/\n+/g, ' ')
      .trim();
    return plain.slice(0, 50) || t('stickyNotes.emptyPlaceholder');
  }

  function switchToNote(noteId: string) {
    if (noteId === currentNoteId.value) {
      showHistory.value = false;
      return;
    }
    currentNoteId.value = noteId;
    applyNoteToEditor(allNotes.value[noteId]);
    showHistory.value = false;
    void saveAllData();
  }

  async function deleteNoteItem(noteId: string) {
    options.deleteStoredNote(noteId);
    const updated = allNotes.value;
    await saveAllData();
    void broadcastSync();
    if (currentNoteId.value === noteId) {
      const remainingIds = Object.keys(updated);
      if (remainingIds.length > 0) {
        currentNoteId.value = remainingIds[0];
        applyNoteToEditor(allNotes.value[remainingIds[0]]);
      }
      else {
        const now = Date.now();
        const newId = `note-${now}`;
        const newNote: StickyNoteItem = {
          id: newId,
          content: '',
          colorId: getNextRandomColor(),
          createdAt: now,
          updatedAt: now,
        };
        allNotes.value = { [newId]: newNote };
        currentNoteId.value = newId;
        applyNoteToEditor(newNote);
        await saveAllData();
      }
    }
  }

  return {
    showHistory,
    searchQuery,
    noteList,
    toggleHistoryDrawer,
    closeHistoryDrawer,
    formatRelativeTime,
    getNoteSummary,
    switchToNote,
    deleteNoteItem,
  };
}

export type StickyNotesHistoryReturn = ReturnType<typeof useStickyNotesHistory>;
