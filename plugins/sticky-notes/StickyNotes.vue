<!-- @author ixxxxoooo -->
<!-- 便签插件（Sticky Notes）— Typora 即时 Markdown 风格，无实体标题栏，上层悬浮控制条，独立便签窗口 -->
<script setup lang="ts">
import type { StickyNoteItem } from './constants';
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { logger } from '@/utils/logger';
import StickyNotesEditor from './components/StickyNotesEditor.vue';
import StickyNotesFloatingBar from './components/StickyNotesFloatingBar.vue';
import StickyNotesHistoryDrawer from './components/StickyNotesHistoryDrawer.vue';
import { useStickyNotesData } from './composables/useStickyNotesData';
import { useStickyNotesEditor } from './composables/useStickyNotesEditor';
import { useStickyNotesFloatingBar } from './composables/useStickyNotesFloatingBar';
import { useStickyNotesHistory } from './composables/useStickyNotesHistory';
import { useStickyNotesInteraction } from './composables/useStickyNotesInteraction';
import { useStickyNotesTheme } from './composables/useStickyNotesTheme';
import { useStickyNotesWindow } from './composables/useStickyNotesWindow';

const { t } = useI18n();
// eslint-disable-next-line ts/no-explicit-any -- useRoute() 在独立窗口中不可用，需要 catch 后赋 null
let route: any = null;
try {
  route = useRoute();
}
catch (e: unknown) {
  logger.debug('StickyNotes', '独立窗口中 useRoute 不可用', e);
  route = null;
}

const showHistory = ref(false);

// 延迟绑定 applyNoteToEditor，解决 data 与 editor composable 的循环依赖
let applyNoteToEditor: (note?: StickyNoteItem) => void = () => {};

const {
  allNotes,
  deleteStoredNote,
  saveError,
  currentNoteId,
  currentNote,
  settings,
  saveAllData,
  loadAllData,
  broadcastSync,
  setupSyncListener,
} = useStickyNotesData({
  route,
  applyNoteToEditor: note => applyNoteToEditor(note),
});

const {
  editor,
  applyNoteToEditor: applyNote,
  focusEditor,
} = useStickyNotesEditor({
  currentNote,
  saveAllData,
  placeholder: t('stickyNotes.emptyPlaceholder'),
});

applyNoteToEditor = applyNote;

const {
  showColorPicker,
  showSettings,
  isFloatingBarVisible,
  onContainerMouseMove,
  onContainerMouseLeave,
  onBarMouseEnter,
  onBarMouseLeave,
  toggleColorPicker,
  toggleSettings,
  closeColorPicker,
  closeAllPopovers,
  closeOtherPopovers,
} = useStickyNotesFloatingBar({
  settings,
  showHistory,
});

const {
  searchQuery,
  noteList,
  toggleHistoryDrawer,
  closeHistoryDrawer,
  formatRelativeTime,
  getNoteSummary,
  switchToNote,
  deleteNoteItem,
} = useStickyNotesHistory({
  deleteStoredNote,
  allNotes,
  currentNoteId,
  showHistory,
  saveAllData,
  broadcastSync,
  applyNoteToEditor: applyNote,
  closeOtherPopovers,
});

const {
  isPinned,
  isStandalone,
  createNewStickyWindow,
  openNoteInNewWindow,
  togglePin,
  closeWindow,
  initStandaloneWindow,
} = useStickyNotesWindow({
  allNotes,
  currentNoteId,
  currentNote,
  settings,
  showHistory,
  saveAllData,
  applyNoteToEditor: applyNote,
});

const { currentTheme, noteStyleVars, selectColor, onCustomColorChange, NOTE_COLORS, getColorTheme }
  = useStickyNotesTheme({
    currentNote,
    settings,
    saveAllData,
    closeColorPicker,
  });

const { onContainerMouseDown } = useStickyNotesInteraction({
  editor,
  focusEditor,
  showHistory,
  showColorPicker,
  showSettings,
  closeHistoryDrawer,
  closeAllPopovers,
  createNewStickyWindow,
  toggleHistoryDrawer,
  isStandalone,
  closeWindow,
});

onMounted(async () => {
  await loadAllData();
  await initStandaloneWindow();
  await setupSyncListener();
});
</script>

<template>
  <div
    class="sticky-container"
    :class="[
      `theme-${currentTheme.id}`,
      `font-${settings.fontSize}`,
      { 'is-custom-color': currentNote?.colorId === 'custom' },
    ]"
    :style="noteStyleVars"
    @mousedown="onContainerMouseDown"
    @mousemove="onContainerMouseMove"
    @mouseleave="onContainerMouseLeave"
  >
    <div v-if="saveError" class="save-error" role="alert">
      {{ t('common.saveFailed') }}
    </div>
    <StickyNotesFloatingBar
      :visible="isFloatingBarVisible"
      :is-pinned="isPinned"
      :is-standalone="isStandalone"
      :show-history="showHistory"
      :show-color-picker="showColorPicker"
      :show-settings="showSettings"
      :current-note="currentNote"
      :settings="settings"
      :note-colors="NOTE_COLORS"
      @bar-mouse-enter="onBarMouseEnter"
      @bar-mouse-leave="onBarMouseLeave"
      @create-new="createNewStickyWindow"
      @toggle-history="toggleHistoryDrawer"
      @toggle-color-picker="toggleColorPicker"
      @toggle-settings="toggleSettings"
      @toggle-pin="togglePin"
      @close-window="closeWindow"
      @select-color="selectColor"
      @custom-color-change="onCustomColorChange"
      @update:settings="settings = $event"
    />

    <StickyNotesEditor :editor="editor" @dismiss-popovers="closeAllPopovers" />

    <StickyNotesHistoryDrawer
      :visible="showHistory"
      :note-list="noteList"
      :current-note-id="currentNoteId"
      :search-query="searchQuery"
      :get-color-theme="getColorTheme"
      :format-relative-time="formatRelativeTime"
      :get-note-summary="getNoteSummary"
      @close="closeHistoryDrawer"
      @update:search-query="searchQuery = $event"
      @switch-to-note="switchToNote"
      @open-in-new-window="openNoteInNewWindow"
      @delete-note="deleteNoteItem"
      @create-new="createNewStickyWindow"
    />
  </div>
</template>

<style scoped src="./StickyNotes.css"></style>
