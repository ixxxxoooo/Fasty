<!-- @author ixxxxoooo -->
<!-- 看板列：标题 + 添加 + 卡片列表 -->
<script setup lang="ts">
import type { TodoBoardColumn, TodoItem, TodoNavKey } from '../types';
import { Columns3, Plus } from 'lucide-vue-next';
import { nextTick, ref, watch } from 'vue';
import TodoTaskCard from './TodoTaskCard.vue';

const props = defineProps<{
  column: TodoBoardColumn
  selectedId: string | null
  editingId: string | null
  editText: string
  dueEditorId: string | null
  quickAddOpen: boolean
  quickAddText: string
  customDue: string
  selectedRemindBefore: number
  duePresets: Array<{ key: string, label: string, offset: number }>
  remindBeforeOptions: Array<{ key: string, ms: number, label: string }>
  snoozeOptions: Array<{ key: string, ms: number, label: string }>
  formatDueLabel: (item: TodoItem) => string
  hasReminder: (item: TodoItem) => boolean
  isOverdue: (item: TodoItem) => boolean
  isDueToday: (item: TodoItem) => boolean
}>();

const emit = defineEmits<{
  'openQuickAdd': [key: TodoNavKey]
  'closeQuickAdd': []
  'update:quickAddText': [value: string]
  'submitQuickAdd': []
  'select': [id: string]
  'toggle': [item: TodoItem]
  'startEdit': [item: TodoItem]
  'update:editText': [value: string]
  'saveEdit': [item: TodoItem]
  'cancelEdit': []
  'toggleDue': [item: TodoItem]
  'cyclePriority': [item: TodoItem]
  'remove': [id: string]
  'update:customDue': [value: string]
  'setOffset': [item: TodoItem, offset: number]
  'setToday': [item: TodoItem]
  'setTomorrow': [item: TodoItem]
  'applyCustom': [item: TodoItem]
  'setRemindBefore': [item: TodoItem, ms: number]
  'snooze': [item: TodoItem, ms: number]
  'clearDue': [item: TodoItem]
}>();

const quickInput = ref<HTMLInputElement | null>(null);

watch(
  () => props.quickAddOpen,
  (open) => {
    if (open)
      nextTick(() => quickInput.value?.focus());
  },
);
</script>

<template>
  <section class="board-col">
    <header class="board-col-head">
      <span class="board-col-title">{{ column.label }}</span>
      <span class="board-col-count">{{ column.items.length }}</span>
      <div class="board-col-actions">
        <button
          v-if="column.key !== 'done'"
          type="button"
          class="icon-btn visible"
          :title="$t('todoList.add')"
          @click="emit('openQuickAdd', column.key)"
        >
          <Plus :size="14" />
        </button>
        <Columns3 :size="13" class="board-col-deco" />
      </div>
    </header>

    <div v-if="quickAddOpen" class="board-quick-add">
      <input
        ref="quickInput"
        :value="quickAddText"
        class="board-quick-input"
        :placeholder="$t('todoList.addPlaceholder')"
        @input="emit('update:quickAddText', ($event.target as HTMLInputElement).value)"
        @keydown.enter="emit('submitQuickAdd')"
        @keydown.escape="emit('closeQuickAdd')"
      >
    </div>

    <div class="board-col-body">
      <TodoTaskCard
        v-for="item in column.items"
        :key="item.id"
        :item="item"
        :selected="selectedId === item.id"
        :editing="editingId === item.id"
        :edit-text="editText"
        :due-editor-open="dueEditorId === item.id"
        :due-label="formatDueLabel(item)"
        :is-overdue="isOverdue(item)"
        :is-due-today="isDueToday(item)"
        :has-reminder="hasReminder(item)"
        :custom-due="customDue"
        :selected-remind-before="selectedRemindBefore"
        :due-presets="duePresets"
        :remind-before-options="remindBeforeOptions"
        :snooze-options="snoozeOptions"
        @select="emit('select', item.id)"
        @toggle="emit('toggle', item)"
        @start-edit="emit('startEdit', item)"
        @update:edit-text="emit('update:editText', $event)"
        @save-edit="emit('saveEdit', item)"
        @cancel-edit="emit('cancelEdit')"
        @toggle-due="emit('toggleDue', item)"
        @cycle-priority="emit('cyclePriority', item)"
        @remove="emit('remove', item.id)"
        @update:custom-due="emit('update:customDue', $event)"
        @set-offset="emit('setOffset', item, $event)"
        @set-today="emit('setToday', item)"
        @set-tomorrow="emit('setTomorrow', item)"
        @apply-custom="emit('applyCustom', item)"
        @set-remind-before="emit('setRemindBefore', item, $event)"
        @snooze="emit('snooze', item, $event)"
        @clear-due="emit('clearDue', item)"
      />
      <div v-if="!column.items.length && !quickAddOpen" class="board-empty">
        {{ $t('todoList.columnEmpty') }}
      </div>
    </div>
  </section>
</template>
