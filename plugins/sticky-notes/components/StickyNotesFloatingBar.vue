<!-- @author ixxxxoooo -->
<!-- 便签悬浮操作栏 -->
<script setup lang="ts">
import type { StickyNoteColorTheme, StickyNoteItem, StickyNoteSettings } from '../constants';
import { History, Palette, Pin, PinOff, Plus, Settings, X } from 'lucide-vue-next';
import StickyNotesColorPicker from './StickyNotesColorPicker.vue';
import StickyNotesSettingsPopover from './StickyNotesSettingsPopover.vue';

defineProps<{
  visible: boolean
  isPinned: boolean
  isStandalone: boolean
  showHistory: boolean
  showColorPicker: boolean
  showSettings: boolean
  currentNote?: StickyNoteItem
  settings: StickyNoteSettings
  noteColors: StickyNoteColorTheme[]
}>();

const emit = defineEmits<{
  'barMouseEnter': []
  'barMouseLeave': []
  'createNew': []
  'toggleHistory': []
  'toggleColorPicker': []
  'toggleSettings': []
  'togglePin': []
  'closeWindow': []
  'selectColor': [colorId: string]
  'customColorChange': [e: Event]
  'update:settings': [settings: StickyNoteSettings]
}>();
</script>

<template>
  <header
    class="sticky-floating-bar"
    :class="{ visible }"
    data-tauri-drag-region
    @mouseenter="emit('barMouseEnter')"
    @mouseleave="emit('barMouseLeave')"
  >
    <div class="floating-left-actions" data-tauri-drag-region>
      <button class="floating-btn" :title="`${$t('stickyNotes.newNote')} (⌘N)`" @click="emit('createNew')">
        <Plus :size="13" />
      </button>
      <button
        class="floating-btn"
        :class="{ active: showHistory }"
        :title="`${$t('stickyNotes.history')} (⌘L)`"
        @click="emit('toggleHistory')"
      >
        <History :size="12" />
      </button>
    </div>

    <div class="floating-drag-area" data-tauri-drag-region />

    <div class="floating-actions" data-tauri-drag-region>
      <div class="popover-wrapper">
        <button
          class="floating-btn"
          :class="{ active: showColorPicker }"
          :title="$t('stickyNotes.color')"
          @click="emit('toggleColorPicker')"
        >
          <Palette :size="12" />
        </button>
        <StickyNotesColorPicker
          :visible="showColorPicker"
          :note-colors="noteColors"
          :current-note="currentNote"
          @select-color="emit('selectColor', $event)"
          @custom-color-change="emit('customColorChange', $event)"
        />
      </div>

      <button
        class="floating-btn"
        :class="{ active: isPinned }"
        :title="isPinned ? $t('stickyNotes.unpin') : $t('stickyNotes.pin')"
        @click="emit('togglePin')"
      >
        <PinOff v-if="isPinned" :size="12" />
        <Pin v-else :size="12" />
      </button>

      <div class="popover-wrapper">
        <button
          class="floating-btn"
          :class="{ active: showSettings }"
          :title="$t('stickyNotes.settings')"
          @click="emit('toggleSettings')"
        >
          <Settings :size="12" />
        </button>
        <StickyNotesSettingsPopover
          :visible="showSettings"
          :settings="settings"
          @update:settings="emit('update:settings', $event)"
        />
      </div>

      <button
        v-if="isStandalone"
        class="floating-btn close-btn"
        :title="$t('common.closeShortcut')"
        @click="emit('closeWindow')"
      >
        <X :size="12" />
      </button>
    </div>
  </header>
</template>

<style scoped>
.sticky-floating-bar {
  position: absolute;
  top: 5px;
  left: 6px;
  right: 6px;
  height: 26px;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.05);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(0, 0, 0, 0.04);
  -webkit-app-region: drag;
  opacity: 0;
  pointer-events: none;
  transform: translateY(-4px);
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

:global(.dark) .sticky-floating-bar {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.06);
}

.sticky-floating-bar.visible {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0);
}

.floating-drag-area {
  flex: 1;
  height: 100%;
  min-width: 16px;
  -webkit-app-region: drag;
}

.floating-left-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  -webkit-app-region: no-drag;
}

.floating-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  -webkit-app-region: no-drag;
}

.floating-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 19px;
  height: 19px;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  opacity: 0.65;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition:
    opacity 0.12s ease,
    background-color 0.12s ease;
  -webkit-app-region: no-drag;
}

.floating-btn:hover {
  opacity: 1;
  background-color: rgba(0, 0, 0, 0.08);
}

:global(.dark) .floating-btn:hover {
  background-color: rgba(255, 255, 255, 0.15);
}

.floating-btn.active {
  opacity: 1;
  background-color: rgba(0, 0, 0, 0.12);
}

:global(.dark) .floating-btn.active {
  background-color: rgba(255, 255, 255, 0.2);
}

.floating-btn.close-btn:hover {
  background-color: rgba(239, 68, 68, 0.2);
  color: #ef4444;
  opacity: 1;
}

.popover-wrapper {
  position: relative;
  display: inline-flex;
}
</style>
