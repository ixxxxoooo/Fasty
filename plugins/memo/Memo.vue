<!-- @author ixxxxoooo -->
<!-- 备忘录 — Typora 极简风格：左侧可折叠列表 + 右侧无干扰沉浸式书写 -->
<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import MemoEditorPanel from './components/MemoEditorPanel.vue';
import MemoEmptyEditor from './components/MemoEmptyEditor.vue';
import MemoSidebar from './components/MemoSidebar.vue';
import { useMemoData } from './composables/useMemoData';
import { useMemoEditor } from './composables/useMemoEditor';
import { useMemoKeyboard } from './composables/useMemoKeyboard';
import { useMemoLifecycle } from './composables/useMemoLifecycle';
import { useMemoSearch } from './composables/useMemoSearch';

const { t, locale } = useI18n();

// 延迟绑定 flush，解决 data 与 editor composable 的循环依赖
let flushCurrentEditorToNote: () => void = () => {};
let getFilteredNotesFn: () => ReturnType<typeof useMemoSearch>['filteredNotes']['value'] = () => [];

const {
  notes,
  activeId,
  activeNote,
  saveStatus,
  lastSavedTime,
  isDirty,
  isSpeaking,
  isSidebarCollapsed,
  contentLength,
  loadData,
  saveDataNow,
  touchNote,
  addNote,
  deleteNote,
  selectNote,
  speakNote,
  toggleSidebar,
  handleBeforeUnload,
  clearAutoSaveDebounceTimer,
} = useMemoData({
  getFilteredNotes: () => getFilteredNotesFn(),
  flushCurrentEditorToNote: () => flushCurrentEditorToNote(),
});

const { searchQuery, filteredNotes } = useMemoSearch({ notes, activeId });
getFilteredNotesFn = () => filteredNotes.value;

const {
  editor,
  flushCurrentEditorToNote: flushEditor,
  destroyEditor,
} = useMemoEditor({
  activeNote,
  activeId,
  touchNote,
  saveDataNow,
  clearAutoSaveDebounceTimer,
  contentPlaceholder: t('memo.contentPlaceholder'),
});

flushCurrentEditorToNote = flushEditor;

useMemoKeyboard({ isDirty, saveDataNow });

useMemoLifecycle({
  notes,
  activeId,
  isDirty,
  isSpeaking,
  filteredNotes,
  loadData,
  saveDataNow,
  flushCurrentEditorToNote: flushEditor,
  destroyEditor,
  clearAutoSaveDebounceTimer,
  handleBeforeUnload,
});

/** 标题失焦时强制提交编辑器内容并保存 */
function handleTitleBlur(): void {
  flushEditor();
  if (isDirty.value) {
    void saveDataNow();
  }
}

/** 标题输入时更新当前备忘录并触发脏标记 */
function handleTitleUpdate(title: string): void {
  const note = activeNote.value;
  if (!note)
    return;
  note.title = title;
  touchNote(note);
}
</script>

<template>
  <div class="memo">
    <MemoSidebar
      :collapsed="isSidebarCollapsed"
      :search-query="searchQuery"
      :filtered-notes="filteredNotes"
      :active-id="activeId"
      :locale="locale"
      @update:search-query="searchQuery = $event"
      @add-note="addNote"
      @toggle-sidebar="toggleSidebar"
      @select-note="selectNote"
    />

    <main class="editor">
      <MemoEditorPanel
        v-if="activeNote"
        :active-note="activeNote"
        :editor="editor"
        :is-sidebar-collapsed="isSidebarCollapsed"
        :is-speaking="isSpeaking"
        :save-status="saveStatus"
        :last-saved-time="lastSavedTime"
        :content-length="contentLength"
        @toggle-sidebar="toggleSidebar"
        @speak-note="speakNote"
        @delete-note="deleteNote"
        @touch-note="touchNote"
        @update-title="handleTitleUpdate"
        @title-blur="handleTitleBlur"
      />
      <MemoEmptyEditor v-else :is-sidebar-collapsed="isSidebarCollapsed" @toggle-sidebar="toggleSidebar" />
    </main>
  </div>
</template>

<style>
@import './Memo.css';
</style>
