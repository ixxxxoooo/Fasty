// @author ixxxxoooo
// 剪贴板历史 — 键盘快捷键处理

import type { ComputedRef, Ref } from 'vue';
import type { ClipboardEntry } from '@/types';
import { useKeyboard } from '@/composables/useKeyboard';

interface UseClipboardHistoryKeyboardOptions {
  selectedIndex: Ref<number>
  displayEntries: ComputedRef<ClipboardEntry[]>
  selectedEntry: ComputedRef<ClipboardEntry | null>
  showSettingsPanel: Ref<boolean>
  searchQuery?: Ref<string>
  switchCategoryNext: () => void
  switchCategoryPrev: () => void
  pasteAndFill: (entry: ClipboardEntry) => Promise<void>
  deleteEntry: (id: number) => Promise<void>
  toggleFavorite: (id: number) => Promise<void>
}

export function useClipboardHistoryKeyboard(options: UseClipboardHistoryKeyboardOptions) {
  const {
    selectedIndex,
    displayEntries,
    selectedEntry,
    showSettingsPanel,
    searchQuery,
    switchCategoryNext,
    switchCategoryPrev,
    pasteAndFill,
    deleteEntry,
    toggleFavorite,
  } = options;

  function shouldSkipCategorySwitch(): boolean {
    if (showSettingsPanel.value)
      return true;
    const active = document.activeElement as HTMLElement | null;
    const isInput = active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA' || active?.isContentEditable;
    if (isInput && (searchQuery?.value ?? '').trim().length > 0)
      return true;
    return false;
  }

  useKeyboard([
    {
      key: 'ArrowLeft',
      fireInInput: true,
      skipWhen: shouldSkipCategorySwitch,
      handler: () => {
        switchCategoryPrev();
      },
    },
    {
      key: 'ArrowRight',
      fireInInput: true,
      skipWhen: shouldSkipCategorySwitch,
      handler: () => {
        switchCategoryNext();
      },
    },
    {
      key: 'ArrowDown',
      fireInInput: true,
      handler: () => {
        if (selectedIndex.value < displayEntries.value.length - 1)
          selectedIndex.value++;
      },
    },
    {
      key: 'ArrowUp',
      fireInInput: true,
      handler: () => {
        if (selectedIndex.value > 0)
          selectedIndex.value--;
      },
    },
    {
      key: 'Enter',
      meta: true,
      fireInInput: true,
      handler: () => {
        if (selectedEntry.value)
          void pasteAndFill(selectedEntry.value);
      },
    },
    {
      key: 'Enter',
      fireInInput: true,
      handler: () => {
        if (selectedEntry.value)
          void pasteAndFill(selectedEntry.value);
      },
    },
    {
      key: 'Delete',
      handler: () => {
        if (selectedEntry.value)
          void deleteEntry(selectedEntry.value.id);
      },
    },
    {
      key: 'f',
      meta: true,
      fireInInput: true,
      handler: () => {
        if (selectedEntry.value)
          void toggleFavorite(selectedEntry.value.id);
      },
    },
    {
      key: 'Escape',
      fireInInput: true,
      handler: () => {
        if (showSettingsPanel.value)
          showSettingsPanel.value = false;
      },
    },
  ]);
}
