<!-- @author ixxxxoooo -->
<!-- ToDo 待办 — 分组、优先级、截止时间与到期提醒 -->
<script setup lang="ts">
import { Bell, BellOff, Check, Circle, Clock, Plus, Star, Trash2 } from 'lucide-vue-next';
import { nextTick } from 'vue';
import AppSelect from '@/components/common/AppSelect.vue';
import { useTodoData } from './composables/useTodoData';
import { useTodoDue } from './composables/useTodoDue';
import { useTodoReminders } from './composables/useTodoReminders';
import { PRIORITY_COLORS, PRIORITY_LABELS, PRIORITY_TOOLTIPS } from './constants';

const {
  newText,
  newGroup,
  creatingGroup,
  newGroupName,
  filter,
  inputRef,
  editingId,
  editText,
  newGroupNameRef,
  groupLabel,
  groupOptions,
  filtered,
  groupedItems,
  counts,
  overdueCount,
  loadData,
  saveData,
  addItem,
  toggleDone,
  removeItem,
  clearDone,
  cyclePriority,
  startEdit,
  saveEdit,
  onGroupChange,
  confirmNewGroup,
  cancelNewGroup,
  items,
} = useTodoData();

const {
  dueEditorId,
  customDue,
  duePresets,
  toggleDueEditor,
  setDueOffset,
  setDueToday,
  setDueTomorrow,
  applyCustomDue,
  clearDue,
  onItemRemoved,
  formatDueLabel,
  isOverdue,
  isDueToday,
} = useTodoDue({ items, saveData });

useTodoReminders({
  items,
  saveData,
  loadData,
  focusInput: () => nextTick(() => inputRef.value?.focus()),
});

/** 删除待办并同步关闭提醒面板 */
function handleRemoveItem(id: string): void {
  removeItem(id, onItemRemoved);
}

const priorityLabels = PRIORITY_LABELS;
const priorityColors = PRIORITY_COLORS;
const priorityTooltips = PRIORITY_TOOLTIPS;
</script>

<template>
  <div class="todo-list">
    <!-- 添加栏 -->
    <div class="add-bar">
      <input
        ref="inputRef"
        v-model="newText"
        class="add-input"
        :placeholder="$t('todoList.addPlaceholder')"
        @keydown.enter="addItem"
      >
      <div v-if="creatingGroup" class="new-group-wrap">
        <input
          ref="newGroupNameRef"
          v-model="newGroupName"
          class="new-group-input"
          :placeholder="$t('todoList.newGroupPlaceholder')"
          @keydown.enter="confirmNewGroup"
          @keydown.escape="cancelNewGroup"
        >
        <button class="mini-btn primary" @click="confirmNewGroup">
          {{ $t('todoList.confirmGroup') }}
        </button>
        <button class="mini-btn" @click="cancelNewGroup">
          {{ $t('todoList.cancelGroup') }}
        </button>
      </div>
      <AppSelect v-else v-model="newGroup" :options="groupOptions" size="sm" @change="onGroupChange" />
      <button class="add-btn" :disabled="!newText.trim()" @click="addItem">
        <Plus :size="14" />
      </button>
    </div>

    <!-- 过滤标签 -->
    <div class="filter-row">
      <button class="ftab" :class="[{ active: filter === 'all' }]" @click="filter = 'all'">
        {{ $t('todoList.all') }} ({{ counts.all }})
      </button>
      <button class="ftab" :class="[{ active: filter === 'active' }]" @click="filter = 'active'">
        {{ $t('todoList.pending') }} ({{ counts.active }})
      </button>
      <button class="ftab" :class="[{ active: filter === 'done' }]" @click="filter = 'done'">
        {{ $t('todoList.completed') }} ({{ counts.done }})
      </button>
      <span v-if="overdueCount > 0" class="overdue-badge">{{ $t('todoList.overdue') }} {{ overdueCount }}</span>
      <div class="filter-spacer" />
      <button v-if="counts.done > 0" class="clear-btn" @click="clearDone">
        {{ $t('todoList.clearCompleted') }}
      </button>
    </div>

    <!-- 列表 -->
    <div class="list">
      <template v-for="(groupItems, group) in groupedItems" :key="group">
        <div v-if="Object.keys(groupedItems).length > 1" class="group-head">
          {{ groupLabel(String(group)) }}
          <span class="group-count">{{ groupItems.length }}</span>
        </div>
        <div v-for="item in groupItems" :key="item.id">
          <div
            class="item"
            :class="[
              {
                'done': item.done,
                'overdue': isOverdue(item),
                'due-today': isDueToday(item),
              },
            ]"
          >
            <button class="check-btn" @click="toggleDone(item)">
              <Check v-if="item.done" :size="12" /><Circle v-else :size="12" />
            </button>

            <template v-if="editingId === item.id">
              <input
                v-model="editText"
                class="edit-input"
                autofocus
                @keydown.enter="saveEdit(item)"
                @keydown.escape="editingId = null"
                @blur="saveEdit(item)"
              >
            </template>
            <template v-else>
              <span class="item-text" @dblclick="startEdit(item)">
                <span v-if="item.priority > 0" class="pri" :style="{ color: priorityColors[item.priority] }">{{
                  priorityLabels[item.priority]
                }}</span>
                {{ item.text }}
              </span>
            </template>

            <!-- 截止时间标签 -->
            <button
              v-if="item.dueAt"
              class="due-chip"
              :class="{ 'overdue': isOverdue(item), 'due-today': isDueToday(item) }"
              :title="`${$t('todoList.due')}: ${new Date(item.dueAt).toLocaleString()}`"
              @click="toggleDueEditor(item)"
            >
              <Clock :size="9" />
              {{ formatDueLabel(item) }}
            </button>

            <button
              class="icon-btn"
              :class="{ active: dueEditorId === item.id }"
              :title="$t('todoList.setReminder')"
              @click="toggleDueEditor(item)"
            >
              <Bell v-if="!item.dueAt" :size="11" />
              <BellOff v-else :size="11" />
            </button>
            <button
              class="icon-btn"
              :title="priorityTooltips[item.priority] || $t('todoList.priority')"
              @click="cyclePriority(item)"
            >
              <Star :size="11" :style="{ color: priorityColors[item.priority] }" />
            </button>
            <button class="icon-btn del" :title="$t('common.delete')" @click="handleRemoveItem(item.id)">
              <Trash2 :size="11" />
            </button>
          </div>

          <!-- 提醒时间设置面板 -->
          <div v-if="dueEditorId === item.id" class="due-panel">
            <div class="due-presets">
              <button v-for="p in duePresets" :key="p.key" class="due-preset-btn" @click="setDueOffset(item, p.offset)">
                {{ p.label }}
              </button>
              <button class="due-preset-btn" @click="setDueToday(item)">
                {{ $t('todoList.today6pm') }}
              </button>
              <button class="due-preset-btn" @click="setDueTomorrow(item)">
                {{ $t('todoList.tomorrow9am') }}
              </button>
            </div>
            <div class="due-custom">
              <input v-model="customDue" type="datetime-local" class="due-input">
              <button class="mini-btn primary" @click="applyCustomDue(item)">
                {{ $t('todoList.customDue') }}
              </button>
              <button class="mini-btn danger" @click="clearDue(item)">
                {{ $t('todoList.clearDue') }}
              </button>
            </div>
          </div>
        </div>
      </template>
      <div v-if="!filtered.length" class="empty">
        {{ filter === 'done' ? $t('todoList.noDone') : $t('todoList.emptyHint') }}
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './TodoList.css';
</style>
