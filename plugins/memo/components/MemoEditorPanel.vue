<!-- @author ixxxxoooo -->
<!-- 备忘录右侧编辑区：顶部操作栏、沉浸式书写与底部状态栏 -->
<script setup lang="ts">
import type { Editor } from '@tiptap/vue-3';
import type { MemoNote, MemoSaveStatus } from '../types';
import { EditorContent } from '@tiptap/vue-3';
import { Loader2, PanelLeftOpen, Trash2, Volume2, VolumeX } from 'lucide-vue-next';

const props = defineProps<{
  activeNote: MemoNote
  editor: Editor | undefined
  isSidebarCollapsed: boolean
  isSpeaking: boolean
  saveStatus: MemoSaveStatus
  lastSavedTime: string
  contentLength: number
}>();

const emit = defineEmits<{
  toggleSidebar: []
  speakNote: []
  deleteNote: [id: string]
  touchNote: [note: MemoNote]
  updateTitle: [title: string]
  titleBlur: []
}>();

function onTitleInput(e: Event) {
  emit('updateTitle', (e.target as HTMLInputElement).value);
}
</script>

<template>
  <div class="editor-panel">
    <header class="editor-top-bar">
      <div class="top-bar-left">
        <button
          v-if="isSidebarCollapsed"
          class="ghost-btn expand-btn"
          :title="$t('memo.expandSidebar')"
          @click="emit('toggleSidebar')"
        >
          <PanelLeftOpen :size="15" />
        </button>
      </div>

      <div class="top-bar-right">
        <button
          class="ghost-btn speak-btn"
          :class="{ speaking: isSpeaking }"
          :title="isSpeaking ? ($t('memo.stopSpeak') ?? '停止朗读') : ($t('memo.speak') ?? '朗读')"
          :disabled="!activeNote.content.trim()"
          @click="emit('speakNote')"
        >
          <VolumeX v-if="isSpeaking" :size="14" />
          <Volume2 v-else :size="14" />
        </button>
        <button class="ghost-btn del-btn" :title="$t('common.delete')" @click="emit('deleteNote', activeNote.id)">
          <Trash2 :size="14" />
        </button>
      </div>
    </header>

    <div class="paper-scroll">
      <div class="paper-content">
        <input
          :value="props.activeNote.title"
          class="doc-title-input"
          :placeholder="$t('memo.titlePlaceholder')"
          @input="onTitleInput"
          @blur="emit('titleBlur')"
        >

        <div class="typora-editor">
          <EditorContent :editor="editor" class="wysiwyg-content" />
        </div>
      </div>
    </div>

    <footer class="editor-footer">
      <div class="footer-left">
        <div class="save-status-wrap" :title="$t('memo.manualSaveHint')">
          <span class="status-dot" :class="saveStatus" />
          <span v-if="saveStatus === 'saving'" class="status-text saving">
            <Loader2 :size="11" class="spin-icon" />
            {{ $t('memo.saving') }}
          </span>
          <span v-else-if="saveStatus === 'unsaved'" class="status-text unsaved">
            {{ $t('memo.unsaved') }}
          </span>
          <span v-else class="status-text saved">
            {{ lastSavedTime ? $t('memo.autoSavedAt', { time: lastSavedTime }) : $t('memo.saved') }}
          </span>
        </div>
      </div>
      <div class="footer-right">
        <span class="footer-stat">{{ $t('memo.wordsCount', { count: contentLength }) }}</span>
      </div>
    </footer>
  </div>
</template>
