<!-- @author ixxxxoooo -->
<!-- 任务卡片：方框勾选、选中描边、提醒与操作 -->
<script setup lang="ts">
import type { TodoItem } from '../types';
import { Bell, BellOff, Check, Clock, Star, Trash2 } from 'lucide-vue-next';
import { PRIORITY_COLORS, PRIORITY_I18N_KEYS, PRIORITY_LABELS } from '../constants';
import TodoDuePanel from './TodoDuePanel.vue';

defineProps<{
  item: TodoItem
  selected: boolean
  editing: boolean
  editText: string
  dueEditorOpen: boolean
  dueLabel: string
  isOverdue: boolean
  isDueToday: boolean
  hasReminder: boolean
  customDue: string
  selectedRemindBefore: number
  duePresets: Array<{ key: string, label: string, offset: number }>
  remindBeforeOptions: Array<{ key: string, ms: number, label: string }>
  snoozeOptions: Array<{ key: string, ms: number, label: string }>
}>();

const emit = defineEmits<{
  'select': []
  'toggle': []
  'startEdit': []
  'update:editText': [value: string]
  'saveEdit': []
  'cancelEdit': []
  'toggleDue': []
  'cyclePriority': []
  'remove': []
  'update:customDue': [value: string]
  'setOffset': [offset: number]
  'setToday': []
  'setTomorrow': []
  'applyCustom': []
  'setRemindBefore': [ms: number]
  'snooze': [ms: number]
  'clearDue': []
}>();
</script>

<template>
  <div class="task-wrap">
    <div
      class="task-card"
      :class="{
        selected,
        done: item.done,
        overdue: isOverdue,
      }"
      @click="emit('select')"
    >
      <button
        type="button"
        class="task-check"
        :class="{ checked: item.done }"
        :title="$t('todoList.toggleDone')"
        @click.stop="emit('toggle')"
      >
        <Check v-if="item.done" :size="12" :stroke-width="3" />
      </button>

      <div class="task-body">
        <template v-if="editing">
          <input
            :value="editText"
            class="task-edit"
            autofocus
            @click.stop
            @input="emit('update:editText', ($event.target as HTMLInputElement).value)"
            @keydown.enter="emit('saveEdit')"
            @keydown.escape="emit('cancelEdit')"
            @blur="emit('saveEdit')"
          >
        </template>
        <template v-else>
          <button type="button" class="task-text" @dblclick.stop="emit('startEdit')">
            <span v-if="item.priority > 0" class="task-pri" :style="{ color: PRIORITY_COLORS[item.priority] }">{{
              PRIORITY_LABELS[item.priority]
            }}</span>
            {{ item.text }}
          </button>
          <div v-if="item.dueAt || hasReminder" class="task-meta">
            <button
              type="button"
              class="due-chip"
              :class="{ 'overdue': isOverdue, 'due-today': isDueToday }"
              @click.stop="emit('toggleDue')"
            >
              <Clock :size="10" />
              {{ dueLabel || $t('todoList.setReminder') }}
            </button>
          </div>
        </template>
      </div>

      <div class="task-actions" @click.stop>
        <button
          type="button"
          class="icon-btn"
          :class="{ active: dueEditorOpen || hasReminder }"
          :title="$t('todoList.setReminder')"
          @click="emit('toggleDue')"
        >
          <Bell v-if="hasReminder" :size="13" />
          <BellOff v-else :size="13" />
        </button>
        <button
          type="button"
          class="icon-btn"
          :title="$t(PRIORITY_I18N_KEYS[item.priority])"
          @click="emit('cyclePriority')"
        >
          <Star :size="13" :style="{ color: PRIORITY_COLORS[item.priority] }" />
        </button>
        <button type="button" class="icon-btn del" :title="$t('common.delete')" @click="emit('remove')">
          <Trash2 :size="13" />
        </button>
      </div>
    </div>

    <TodoDuePanel
      v-if="dueEditorOpen"
      :item="item"
      :custom-due="customDue"
      :selected-remind-before="selectedRemindBefore"
      :due-presets="duePresets"
      :remind-before-options="remindBeforeOptions"
      :snooze-options="snoozeOptions"
      @update:custom-due="emit('update:customDue', $event)"
      @set-offset="emit('setOffset', $event)"
      @set-today="emit('setToday')"
      @set-tomorrow="emit('setTomorrow')"
      @apply-custom="emit('applyCustom')"
      @set-remind-before="emit('setRemindBefore', $event)"
      @snooze="emit('snooze', $event)"
      @clear="emit('clearDue')"
    />
  </div>
</template>
