<!-- @author ixxxxoooo -->
<!-- ToDo 待办 — 侧栏导航 + 卡片列表 / 多列看板 + 到期提醒 -->
<script setup lang="ts">
import { Columns3, Eraser, LayoutList, Plus, Search } from 'lucide-vue-next';
import { computed, inject, nextTick, onMounted, ref, watch } from 'vue';
import TodoBoardColumn from './components/TodoBoardColumn.vue';
import TodoEmptyState from './components/TodoEmptyState.vue';
import TodoSidebar from './components/TodoSidebar.vue';
import TodoTaskCard from './components/TodoTaskCard.vue';
import { useTodoData } from './composables/useTodoData';
import { useTodoDue } from './composables/useTodoDue';
import { useTodoReminders } from './composables/useTodoReminders';
import { PRIORITY_COLORS, PRIORITY_I18N_KEYS } from './constants';

const sidebarRef = ref<InstanceType<typeof TodoSidebar> | null>(null);
const addInputRef = ref<HTMLInputElement | null>(null);

/** 标题栏扩展区域（搜索） */
const headerExtraRef = inject<import('vue').Ref<HTMLElement | null>>('headerExtraRef');
const headerExtraEl = computed(() => headerExtraRef?.value ?? null);

const {
  newText,
  newPriority,
  activeNav,
  viewMode,
  searchQuery,
  selectedId,
  editingId,
  editText,
  creatingGroup,
  newGroupName,
  quickAddColumn,
  quickAddText,
  navItems,
  filtered,
  boardColumns,
  currentTitle,
  bindFocusHandlers,
  loadData,
  saveData,
  selectNav,
  setViewMode,
  selectItem,
  addItem,
  openQuickAdd,
  closeQuickAdd,
  submitQuickAdd,
  toggleDone,
  removeItem,
  clearDone,
  cyclePriority,
  setNewPriority,
  startEdit,
  cancelEdit,
  saveEdit,
  startCreateGroup,
  confirmNewGroup,
  cancelNewGroup,
  focusInput,
  items,
} = useTodoData();

const {
  dueEditorId,
  customDue,
  selectedRemindBefore,
  duePresets,
  remindBeforeOptions,
  snoozeOptions,
  toggleDueEditor,
  setDueOffset,
  setDueToday,
  setDueTomorrow,
  applyCustomDue,
  setRemindBefore,
  snooze,
  clearDue,
  onItemRemoved,
  formatDueLabel,
  hasReminder,
  isOverdue,
  isDueToday,
} = useTodoDue({ items, saveData });

useTodoReminders({
  items,
  saveData,
  loadData,
  focusInput: () => nextTick(() => focusInput()),
});

onMounted(() => {
  bindFocusHandlers({
    focusInput: () => addInputRef.value?.focus(),
    focusGroupName: () => sidebarRef.value?.focusGroupName(),
  });
});

watch(creatingGroup, (val) => {
  if (val)
    nextTick(() => sidebarRef.value?.focusGroupName());
});

/** 删除并关闭提醒面板 */
function handleRemoveItem(id: string): void {
  removeItem(id, onItemRemoved);
}

/** 列表空态过滤语义 */
const emptyFilter = computed(() => {
  if (activeNav.value === 'done')
    return 'done' as const;
  if (activeNav.value === 'overdue')
    return 'overdue' as const;
  return 'all' as const;
});
</script>

<template>
  <div class="todo-list" :class="[`mode-${viewMode}`]">
    <Teleport v-if="headerExtraEl" :to="headerExtraEl">
      <div class="todo-header-search">
        <Search :size="13" class="todo-header-search-icon" />
        <input v-model="searchQuery" class="todo-header-search-input" :placeholder="$t('todoList.searchPlaceholder')">
      </div>
    </Teleport>

    <TodoSidebar
      ref="sidebarRef"
      v-model:new-group-name="newGroupName"
      :items="navItems"
      :active-nav="activeNav"
      :creating-group="creatingGroup"
      @select="selectNav"
      @start-create="startCreateGroup"
      @confirm-create="confirmNewGroup"
      @cancel-create="cancelNewGroup"
    />

    <div class="todo-main">
      <div class="todo-main-bar">
        <h2 class="todo-main-title">
          {{ currentTitle }}
        </h2>
        <div class="todo-main-actions">
          <button
            type="button"
            class="view-btn"
            :class="{ active: viewMode === 'list' }"
            :title="$t('todoList.viewList')"
            @click="setViewMode('list')"
          >
            <LayoutList :size="14" />
          </button>
          <button
            type="button"
            class="view-btn"
            :class="{ active: viewMode === 'board' }"
            :title="$t('todoList.viewBoard')"
            @click="setViewMode('board')"
          >
            <Columns3 :size="14" />
          </button>
          <button
            v-if="items.some((i) => i.done)"
            type="button"
            class="view-btn"
            :title="$t('todoList.clearCompleted')"
            @click="clearDone"
          >
            <Eraser :size="14" />
          </button>
        </div>
      </div>

      <!-- 列表视图 -->
      <template v-if="viewMode === 'list'">
        <div v-if="activeNav !== 'done'" class="todo-composer">
          <div class="priority-picker">
            <button
              v-for="(key, idx) in PRIORITY_I18N_KEYS"
              :key="key"
              type="button"
              class="pri-dot"
              :class="{ active: newPriority === idx }"
              :style="{ color: PRIORITY_COLORS[idx] }"
              :title="$t(key)"
              @click="setNewPriority(idx as 0 | 1 | 2)"
            >
              <span v-if="idx === 0" class="pri-dot-inner" />
              <span v-else>{{ idx === 1 ? '★' : '🔥' }}</span>
            </button>
          </div>
          <input
            ref="addInputRef"
            v-model="newText"
            class="composer-input"
            :placeholder="$t('todoList.addPlaceholder')"
            @keydown.enter="addItem"
          >
          <button type="button" class="composer-add" :disabled="!newText.trim()" @click="addItem">
            <Plus :size="14" />
          </button>
        </div>

        <div v-if="!headerExtraEl" class="todo-inline-search">
          <Search :size="13" class="search-icon" />
          <input v-model="searchQuery" class="search-input" :placeholder="$t('todoList.searchPlaceholder')">
        </div>

        <div class="todo-cards">
          <TodoTaskCard
            v-for="item in filtered"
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
            @select="selectItem(item.id)"
            @toggle="toggleDone(item)"
            @start-edit="startEdit(item)"
            @update:edit-text="editText = $event"
            @save-edit="saveEdit(item)"
            @cancel-edit="cancelEdit"
            @toggle-due="toggleDueEditor(item)"
            @cycle-priority="cyclePriority(item)"
            @remove="handleRemoveItem(item.id)"
            @update:custom-due="customDue = $event"
            @set-offset="setDueOffset(item, $event)"
            @set-today="setDueToday(item)"
            @set-tomorrow="setDueTomorrow(item)"
            @apply-custom="applyCustomDue(item)"
            @set-remind-before="setRemindBefore(item, $event)"
            @snooze="snooze(item, $event)"
            @clear-due="clearDue(item)"
          />
          <TodoEmptyState v-if="!filtered.length" :filter="emptyFilter" :has-search="!!searchQuery.trim()" />
        </div>
      </template>

      <!-- 看板视图 -->
      <div v-else class="todo-board">
        <TodoBoardColumn
          v-for="col in boardColumns"
          :key="col.key"
          :column="col"
          :selected-id="selectedId"
          :editing-id="editingId"
          :edit-text="editText"
          :due-editor-id="dueEditorId"
          :quick-add-open="quickAddColumn === col.key"
          :quick-add-text="quickAddText"
          :custom-due="customDue"
          :selected-remind-before="selectedRemindBefore"
          :due-presets="duePresets"
          :remind-before-options="remindBeforeOptions"
          :snooze-options="snoozeOptions"
          :format-due-label="formatDueLabel"
          :has-reminder="hasReminder"
          :is-overdue="isOverdue"
          :is-due-today="isDueToday"
          @open-quick-add="openQuickAdd"
          @close-quick-add="closeQuickAdd"
          @update:quick-add-text="quickAddText = $event"
          @submit-quick-add="submitQuickAdd(col)"
          @select="selectItem"
          @toggle="toggleDone"
          @start-edit="startEdit"
          @update:edit-text="editText = $event"
          @save-edit="saveEdit"
          @cancel-edit="cancelEdit"
          @toggle-due="toggleDueEditor"
          @cycle-priority="cyclePriority"
          @remove="handleRemoveItem"
          @update:custom-due="customDue = $event"
          @set-offset="setDueOffset"
          @set-today="setDueToday"
          @set-tomorrow="setDueTomorrow"
          @apply-custom="applyCustomDue"
          @set-remind-before="setRemindBefore"
          @snooze="snooze"
          @clear-due="clearDue"
        />
      </div>
    </div>
  </div>
</template>

<style>
@import './TodoList.css';
</style>
