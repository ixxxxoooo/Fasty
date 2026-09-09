// @author ixxxxoooo
// 便签主题管理：CSS 变量计算与颜色方案切换

import type { ComputedRef, Ref } from 'vue';
import type { StickyNoteColorTheme, StickyNoteItem, StickyNoteSettings } from '../constants';
import { computed } from 'vue';
import { getColorTheme, NOTE_COLORS } from '../constants';

export interface UseStickyNotesThemeOptions {
  currentNote: ComputedRef<StickyNoteItem | undefined>
  settings: Ref<StickyNoteSettings>
  saveAllData: (shouldBroadcast?: boolean) => Promise<void>
  closeColorPicker: () => void
}

export function useStickyNotesTheme(options: UseStickyNotesThemeOptions) {
  const { currentNote, settings, saveAllData, closeColorPicker } = options;

  const currentTheme = computed<StickyNoteColorTheme>(() => {
    if (!currentNote.value)
      return NOTE_COLORS[0];
    return getColorTheme(currentNote.value.colorId);
  });

  const noteStyleVars = computed(() => {
    const theme = currentTheme.value;
    const isCustom = currentNote.value?.colorId === 'custom' && currentNote.value?.customColor;
    const customHex = currentNote.value?.customColor || '#FEF3A2';

    if (isCustom) {
      return {
        '--note-bg': customHex,
        '--note-text': '#1E293B',
        '--note-border': 'rgba(0, 0, 0, 0.12)',
        '--note-meta': 'rgba(30, 41, 59, 0.65)',
        '--note-opacity': (settings.value.opacity / 100).toString(),
      };
    }

    return {
      '--note-bg-light': theme.bgLight,
      '--note-bg-dark': theme.bgDark,
      '--note-border-light': theme.borderLight,
      '--note-border-dark': theme.borderDark,
      '--note-text-light': theme.textLight,
      '--note-text-dark': theme.textDark,
      '--note-meta-light': theme.metaLight,
      '--note-meta-dark': theme.metaDark,
      '--note-opacity': (settings.value.opacity / 100).toString(),
    };
  });

  function selectColor(colorId: string) {
    if (currentNote.value) {
      currentNote.value.colorId = colorId;
      currentNote.value.customColor = undefined;
      currentNote.value.updatedAt = Date.now();
      void saveAllData();
    }
    closeColorPicker();
  }

  function onCustomColorChange(e: Event) {
    const val = (e.target as HTMLInputElement).value;
    if (currentNote.value && val) {
      currentNote.value.colorId = 'custom';
      currentNote.value.customColor = val;
      currentNote.value.updatedAt = Date.now();
      void saveAllData();
    }
    closeColorPicker();
  }

  return {
    currentTheme,
    noteStyleVars,
    selectColor,
    onCustomColorChange,
    NOTE_COLORS,
    getColorTheme,
  };
}

export type StickyNotesThemeReturn = ReturnType<typeof useStickyNotesTheme>;
