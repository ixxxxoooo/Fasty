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
      <div style="flex: 1" />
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
            class="item" :class="[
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
.todo-list {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  padding: 10px;
  gap: 8px;
}
.add-bar {
  display: flex;
  gap: 6px;
  align-items: center;
}
.add-input {
  flex: 1;
  padding: 7px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: 12px;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  outline: none;
  min-width: 0;
}
.add-input:focus {
  border-color: var(--color-accent);
}
.new-group-wrap {
  display: flex;
  gap: 4px;
  align-items: center;
  flex: 1;
  min-width: 0;
}
.new-group-input {
  flex: 1;
  min-width: 0;
  padding: 5px 8px;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-sm);
  font-size: 11px;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  outline: none;
}
.mini-btn {
  padding: 4px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: 10px;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}
.mini-btn:hover {
  background: var(--color-bg-tertiary);
}
.mini-btn.primary {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.mini-btn.danger {
  border-color: var(--color-error);
  color: var(--color-error);
}
.add-btn {
  width: 32px;
  height: 32px;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-md);
  background: var(--color-accent);
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.add-btn:hover:not(:disabled) {
  opacity: 0.9;
}
.add-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.filter-row {
  display: flex;
  gap: 4px;
  align-items: center;
}
.ftab {
  padding: 3px 8px;
  border: none;
  border-radius: 10px;
  background: transparent;
  font-size: 10px;
  color: var(--color-text-tertiary);
  cursor: pointer;
}
.ftab:hover {
  background: var(--color-bg-tertiary);
}
.ftab.active {
  background: var(--color-accent);
  color: #fff;
}
.overdue-badge {
  font-size: 9px;
  padding: 1px 6px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
  color: var(--color-error);
  font-weight: 600;
}
.clear-btn {
  padding: 2px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: transparent;
  font-size: 9px;
  color: var(--color-text-tertiary);
  cursor: pointer;
}
.clear-btn:hover {
  color: var(--color-error);
  border-color: var(--color-error);
}
.list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.group-head {
  font-size: 10px;
  font-weight: 600;
  color: var(--color-text-tertiary);
  padding: 6px 4px 2px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.group-count {
  font-size: 9px;
  color: var(--color-text-quaternary, var(--color-text-tertiary));
}
.item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  transition: background 0.1s;
}
.item:hover {
  background: var(--color-bg-tertiary);
}
.item.done {
  opacity: 0.5;
}
.item.overdue {
  background: color-mix(in srgb, var(--color-error) 5%, transparent);
}
.check-btn {
  width: 20px;
  height: 20px;
  border: 1.5px solid var(--color-border);
  border-radius: 50%;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: all 0.12s;
}
.item.done .check-btn {
  border-color: var(--color-success);
  background: var(--color-success);
  color: #fff;
}
.check-btn:hover {
  border-color: var(--color-accent);
}
.item-text {
  flex: 1;
  font-size: 12px;
  color: var(--color-text-primary);
  cursor: default;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.item.done .item-text {
  text-decoration: line-through;
  color: var(--color-text-tertiary);
}
.pri {
  margin-right: 4px;
}
.edit-input {
  flex: 1;
  padding: 2px 6px;
  border: 1px solid var(--color-accent);
  border-radius: 3px;
  font-size: 12px;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  outline: none;
  min-width: 0;
}
.due-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border: none;
  border-radius: 8px;
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
  font-size: 9px;
  cursor: pointer;
  flex-shrink: 0;
  white-space: nowrap;
}
.due-chip.overdue {
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
  color: var(--color-error);
  font-weight: 600;
}
.due-chip.due-today {
  background: color-mix(in srgb, var(--color-warning) 14%, transparent);
  color: var(--color-warning);
}
.icon-btn {
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.1s;
  flex-shrink: 0;
}
.item:hover .icon-btn,
.icon-btn.active {
  opacity: 1;
}
.icon-btn:hover {
  background: var(--color-bg-tertiary);
}
.icon-btn.del:hover {
  background: var(--color-error);
  color: #fff;
}
.due-panel {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  margin: 2px 0 6px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-sm);
}
.due-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.due-preset-btn {
  padding: 3px 8px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: 10px;
  cursor: pointer;
}
.due-preset-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.due-custom {
  display: flex;
  gap: 4px;
  align-items: center;
}
.due-input {
  flex: 1;
  min-width: 0;
  padding: 3px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 10px;
}
.empty {
  text-align: center;
  padding: 30px;
  font-size: 12px;
  color: var(--color-text-tertiary);
}
</style>
