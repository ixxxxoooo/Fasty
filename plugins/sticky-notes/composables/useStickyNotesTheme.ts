// @author ixxxxoooo
// 便签主题管理：实色背景 + 颜色方案切换（不依赖易失效的 CSS 变量穿透）

import type { ComputedRef, Ref } from 'vue';
import type { StickyNoteColorTheme, StickyNoteItem, StickyNoteSettings } from '../constants';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { getColorTheme, NOTE_COLORS } from '../constants';

export interface UseStickyNotesThemeOptions {
  currentNote: ComputedRef<StickyNoteItem | undefined>
  settings: Ref<StickyNoteSettings>
  saveAllData: (shouldBroadcast?: boolean) => Promise<void>
  closeColorPicker: () => void
}

/** 读取当前是否深色（html.dark / 系统偏好） */
export function readDocumentIsDark(): boolean {
  if (typeof document === 'undefined')
    return false;
  const root = document.documentElement;
  if (root.classList.contains('dark'))
    return true;
  if (root.classList.contains('light'))
    return false;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function')
    return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/**
 * 根据便签与深浅色模式计算内联样式。
 * 必须直接写 backgroundColor/color：裸壳 + HudWindow 下若仅靠 var(--note-bg-*)，
 * 变量未生效时背景会变成透明，所有便签看起来都是同一块毛玻璃。
 */
export function buildNoteInlineStyle(
  note: StickyNoteItem | undefined,
  opacityPercent: number,
  isDark: boolean,
): Record<string, string> {
  const opacity = (opacityPercent / 100).toString();
  const isCustom = note?.colorId === 'custom' && !!note.customColor;

  if (isCustom) {
    const customHex = note.customColor || '#FEF3A2';
    return {
      'backgroundColor': customHex,
      'color': '#1E293B',
      '--note-bg': customHex,
      '--note-text': '#1E293B',
      '--note-border': 'rgba(0, 0, 0, 0.12)',
      '--note-meta': 'rgba(30, 41, 59, 0.65)',
      '--note-opacity': opacity,
      opacity,
    };
  }

  const theme = note ? getColorTheme(note.colorId) : NOTE_COLORS[0];
  const bg = isDark ? theme.bgDark : theme.bgLight;
  const text = isDark ? theme.textDark : theme.textLight;
  const border = isDark ? theme.borderDark : theme.borderLight;
  const meta = isDark ? theme.metaDark : theme.metaLight;

  return {
    'backgroundColor': bg,
    'color': text,
    '--note-bg-light': theme.bgLight,
    '--note-bg-dark': theme.bgDark,
    '--note-border-light': theme.borderLight,
    '--note-border-dark': theme.borderDark,
    '--note-text-light': theme.textLight,
    '--note-text-dark': theme.textDark,
    '--note-meta-light': theme.metaLight,
    '--note-meta-dark': theme.metaDark,
    '--note-bg': bg,
    '--note-text': text,
    '--note-border': border,
    '--note-meta': meta,
    '--note-opacity': opacity,
    opacity,
  };
}

export function useStickyNotesTheme(options: UseStickyNotesThemeOptions) {
  const { currentNote, settings, saveAllData, closeColorPicker } = options;

  const isDark = ref(readDocumentIsDark());
  let themeObserver: MutationObserver | null = null;
  let mediaQuery: MediaQueryList | null = null;

  function refreshIsDark() {
    isDark.value = readDocumentIsDark();
  }

  function onMediaChange() {
    refreshIsDark();
  }

  onMounted(() => {
    refreshIsDark();
    if (typeof document !== 'undefined') {
      themeObserver = new MutationObserver(refreshIsDark);
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      mediaQuery.addEventListener('change', onMediaChange);
    }
  });

  onUnmounted(() => {
    themeObserver?.disconnect();
    themeObserver = null;
    mediaQuery?.removeEventListener('change', onMediaChange);
    mediaQuery = null;
  });

  const currentTheme = computed<StickyNoteColorTheme>(() => {
    if (!currentNote.value)
      return NOTE_COLORS[0];
    return getColorTheme(currentNote.value.colorId);
  });

  const noteStyleVars = computed(() => {
    return buildNoteInlineStyle(currentNote.value, settings.value.opacity, isDark.value);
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
    isDark,
  };
}

export type StickyNotesThemeReturn = ReturnType<typeof useStickyNotesTheme>;
