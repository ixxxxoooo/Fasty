<!-- @author ixxxxoooo -->
<!-- 便签颜色选择器浮层 -->
<script setup lang="ts">
import type { StickyNoteColorTheme, StickyNoteItem } from '../constants';
import { Plus } from 'lucide-vue-next';
import { ref } from 'vue';

defineProps<{
  visible: boolean
  noteColors: StickyNoteColorTheme[]
  currentNote?: StickyNoteItem
}>();

const emit = defineEmits<{
  selectColor: [colorId: string]
  customColorChange: [e: Event]
}>();

const customColorInput = ref<HTMLInputElement | null>(null);

function openCustomColorPicker() {
  customColorInput.value?.click();
}
</script>

<template>
  <div v-if="visible" class="color-popover" @click.stop @mousedown.stop>
    <div class="palette-grid">
      <button
        v-for="c in noteColors"
        :key="c.id"
        class="color-dot-btn"
        :class="{ active: currentNote?.colorId === c.id }"
        :style="{ backgroundColor: c.bgLight }"
        :title="$t(c.nameKey)"
        @click="emit('selectColor', c.id)"
      />
      <button
        class="color-dot-btn custom-color-btn"
        :class="{ active: currentNote?.colorId === 'custom' }"
        :style="{ backgroundColor: currentNote?.customColor || '#FEF3A2' }"
        :title="$t('stickyNotes.customColor')"
        @click="openCustomColorPicker"
      >
        <Plus :size="10" />
      </button>
    </div>
    <input
      ref="customColorInput"
      type="color"
      class="hidden-color-picker"
      @change="emit('customColorChange', $event)"
    >
  </div>
</template>

<style scoped>
.color-popover {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 100;
  background: #ffffff;
  color: #1e293b;
  border-radius: var(--radius-md);
  padding: 8px;
  box-shadow:
    0 4px 16px rgba(0, 0, 0, 0.18),
    0 0 0 1px rgba(0, 0, 0, 0.08);
  -webkit-app-region: no-drag;
}

:global(.dark) .color-popover {
  background: #1e232b;
  color: #f1f5f9;
  box-shadow:
    0 4px 16px rgba(0, 0, 0, 0.35),
    0 0 0 1px rgba(255, 255, 255, 0.1);
}

.palette-grid {
  display: grid;
  grid-template-columns: repeat(4, 22px);
  gap: 6px;
}

.color-dot-btn {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid rgba(0, 0, 0, 0.15);
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    transform 0.1s ease,
    box-shadow 0.1s ease;
}

.color-dot-btn:hover {
  transform: scale(1.15);
}

.color-dot-btn.active {
  box-shadow: 0 0 0 2px #007aff;
  transform: scale(1.1);
}

.custom-color-btn {
  color: #475569;
  border: 1px dashed rgba(0, 0, 0, 0.3);
}

.hidden-color-picker {
  position: absolute;
  opacity: 0;
  pointer-events: none;
  width: 0;
  height: 0;
}
</style>
