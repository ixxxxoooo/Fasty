<!-- @author ixxxxoooo -->
<!-- ToDo 待办 — 轻量待办清单，分组、优先级、快速添加 -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, inject, nextTick, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { Plus, Trash2, Check, Circle, Star, ChevronDown, ChevronUp, GripVertical, Bell, BellOff } from 'lucide-vue-next';
import { fasty } from '@/services/fasty-api';
import { listen } from '@tauri-apps/api/event';

const { t } = useI18n();
const DEFAULT_GROUP = '默认';

interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  priority: 0 | 1 | 2;
  group: string;
  createdAt: number;
  /** 到期/提醒时间（可选） */
  dueAt?: number;
  /** 是否已发送过提醒 */
  reminded?: boolean;
}

const pluginData = inject<Ref<Record<string, any>>>('pluginData');
const items = ref<TodoItem[]>([]);
const newText = ref('');
const newGroup = ref(DEFAULT_GROUP);
const newPriority = ref<0 | 1 | 2>(0);
const filter = ref<'all' | 'active' | 'done'>('all');
const inputRef = ref<HTMLInputElement | null>(null);
const editingId = ref<string | null>(null);
const editText = ref('');

const groups = computed(() => {
  const set = new Set(items.value.map(i => i.group));
  return [DEFAULT_GROUP, ...Array.from(set).filter(g => g !== DEFAULT_GROUP)];
});

/** 显示分组名称（默认分组走 i18n） */
function groupLabel(group: string): string {
  return group === DEFAULT_GROUP ? t('todoList.defaultGroup') : group;
}

/** 分组下拉选项（含“新建分组”占位项） */
const groupOptions = computed(() => [
  ...groups.value.map((g) => ({ value: g, label: groupLabel(g) })),
  { value: '__new__', label: t('todoList.newGroup') },
]);

const filtered = computed(() => {
  let list = [...items.value];
  if (filter.value === 'active') list = list.filter(i => !i.done);
  if (filter.value === 'done') list = list.filter(i => i.done);
  list.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.priority !== b.priority) return b.priority - a.priority;
    return b.createdAt - a.createdAt;
  });
  return list;
});

const groupedItems = computed(() => {
  const map: Record<string, TodoItem[]> = {};
  for (const item of filtered.value) {
    (map[item.group] ??= []).push(item);
  }
  return map;
});

const counts = computed(() => ({
  all: items.value.length,
  active: items.value.filter(i => !i.done).length,
  done: items.value.filter(i => i.done).length,
}));

function loadData() {
  if (pluginData?.value?.items) items.value = pluginData.value.items;
}
function saveData() {
  if (pluginData?.value) pluginData.value.items = items.value;
}

function addItem() {
  const text = newText.value.trim();
  if (!text) return;
  items.value.push({
    id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    done: false,
    priority: newPriority.value,
    group: newGroup.value,
    createdAt: Date.now(),
  });
  newText.value = '';
  newPriority.value = 0;
  saveData();
  nextTick(() => inputRef.value?.focus());
}

function toggleDone(item: TodoItem) {
  item.done = !item.done;
  saveData();
}

function removeItem(id: string) {
  items.value = items.value.filter(i => i.id !== id);
  saveData();
}

function clearDone() {
  items.value = items.value.filter(i => !i.done);
  saveData();
}

function cyclePriority(item: TodoItem) {
  item.priority = ((item.priority + 1) % 3) as 0 | 1 | 2;
  saveData();
}

function startEdit(item: TodoItem) {
  editingId.value = item.id;
  editText.value = item.text;
}

function saveEdit(item: TodoItem) {
  if (editText.value.trim()) item.text = editText.value.trim();
  editingId.value = null;
  saveData();
}

const priorityLabels = ['', '⭐', '🔥'];
const priorityColors = ['var(--color-text-tertiary)', '#f59e0b', '#ef4444'];

/** 提醒检查定时器 */
let reminderTimer: ReturnType<typeof setInterval> | null = null;
/** 通知点击监听取消函数 */
let notifyUnlisten: (() => void) | null = null;

/** 检查到期项并发送通知 */
async function checkReminders() {
  const now = Date.now();
  for (const item of items.value) {
    if (item.done || !item.dueAt || item.reminded) continue;
    if (now >= item.dueAt) {
      try {
        await fasty.showNotificationWithId(
          t('todoList.reminderTitle') ?? '待办提醒',
          item.text,
          `todo-${item.id}`,
        );
        item.reminded = true;
        saveData();
      } catch (e) {
        // 忽略通知错误
      }
    }
  }
}

/** 设置到期时间（分钟数） */
function setDueMinutes(item: TodoItem, minutes: number) {
  item.dueAt = Date.now() + minutes * 60 * 1000;
  item.reminded = false;
  saveData();
}

/** 清除到期时间 */
function clearDue(item: TodoItem) {
  item.dueAt = undefined;
  item.reminded = false;
  saveData();
}

/** 格式化到期时间 */
function formatDue(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

onMounted(async () => {
  loadData();
  nextTick(() => inputRef.value?.focus());

  // 每 30 秒检查一次到期项
  reminderTimer = setInterval(checkReminders, 30_000);

  // 监听通知点击事件 — 标记对应待办为已完成
  notifyUnlisten = await listen<{ notificationId: string }>('notification-click', (event) => {
    const nid = event.payload.notificationId;
    if (nid.startsWith('todo-')) {
      const todoId = nid.replace('todo-', '');
      const item = items.value.find(i => i.id === todoId);
      if (item && !item.done) {
        item.done = true;
        saveData();
      }
    }
  });
});

onUnmounted(() => {
  if (reminderTimer) clearInterval(reminderTimer);
  if (notifyUnlisten) notifyUnlisten();
});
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
      />
      <AppSelect v-model="newGroup" :options="groupOptions" size="sm" />
      <button class="add-btn" @click="addItem" :disabled="!newText.trim()"><Plus :size="14" /></button>
    </div>

    <!-- 过滤标签 -->
    <div class="filter-row">
      <button :class="['ftab', { active: filter === 'all' }]" @click="filter = 'all'">{{ $t('todoList.all') }} ({{ counts.all }})</button>
      <button :class="['ftab', { active: filter === 'active' }]" @click="filter = 'active'">{{ $t('todoList.pending') }} ({{ counts.active }})</button>
      <button :class="['ftab', { active: filter === 'done' }]" @click="filter = 'done'">{{ $t('todoList.completed') }} ({{ counts.done }})</button>
      <div style="flex:1" />
      <button v-if="counts.done > 0" class="clear-btn" @click="clearDone">{{ $t('todoList.clearCompleted') }}</button>
    </div>

    <!-- 列表 -->
    <div class="list">
      <template v-for="(groupItems, group) in groupedItems" :key="group">
        <div v-if="Object.keys(groupedItems).length > 1" class="group-head">{{ groupLabel(String(group)) }}</div>
        <div v-for="item in groupItems" :key="item.id" :class="['item', { done: item.done }]">
          <button class="check-btn" @click="toggleDone(item)">
            <Check v-if="item.done" :size="12" /><Circle v-else :size="12" />
          </button>

          <template v-if="editingId === item.id">
            <input v-model="editText" class="edit-input" @keydown.enter="saveEdit(item)" @keydown.escape="editingId = null" @blur="saveEdit(item)" autofocus />
          </template>
          <template v-else>
            <span class="item-text" @dblclick="startEdit(item)">
              <span v-if="item.priority > 0" class="pri" :style="{ color: priorityColors[item.priority] }">{{ priorityLabels[item.priority] }}</span>
              {{ item.text }}
            </span>
          </template>

          <button class="icon-btn" @click="cyclePriority(item)" :title="$t('todoList.priority')">
            <Star :size="11" :style="{ color: priorityColors[item.priority] }" />
          </button>
          <button v-if="!item.dueAt" class="icon-btn" @click="setDueMinutes(item, 30)" :title="$t('todoList.remindIn30') ?? '30分钟后提醒'">
            <Bell :size="11" />
          </button>
          <button v-else class="icon-btn due-active" @click="clearDue(item)" :title="formatDue(item.dueAt)">
            <BellOff :size="11" />
          </button>
          <button class="icon-btn del" @click="removeItem(item.id)" :title="$t('common.delete')"><Trash2 :size="11" /></button>
        </div>
      </template>
      <div v-if="!filtered.length" class="empty">{{ filter === 'done' ? $t('todoList.noDone') : $t('todoList.emptyHint') }}</div>
    </div>
  </div>
</template>

<style scoped>
.todo-list { display: flex; flex-direction: column; height: 100%; overflow: hidden; padding: 10px; gap: 8px; }
.add-bar { display: flex; gap: 6px; }
.add-input { flex: 1; padding: 7px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md); font-size: 12px; background: var(--color-bg-primary); color: var(--color-text-primary); outline: none; }
.add-input:focus { border-color: var(--color-accent); }
.group-sel { padding: 4px 6px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); font-size: 10px; background: var(--color-bg-primary); color: var(--color-text-secondary); cursor: pointer; outline: none; max-width: 80px; }
.add-btn { width: 32px; height: 32px; border: 1px solid var(--color-accent); border-radius: var(--radius-md); background: var(--color-accent); color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.add-btn:hover:not(:disabled) { opacity: 0.9; }
.add-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.filter-row { display: flex; gap: 4px; align-items: center; }
.ftab { padding: 3px 8px; border: none; border-radius: 10px; background: transparent; font-size: 10px; color: var(--color-text-tertiary); cursor: pointer; }
.ftab:hover { background: var(--color-bg-tertiary); }
.ftab.active { background: var(--color-accent); color: #fff; }
.clear-btn { padding: 2px 8px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: transparent; font-size: 9px; color: var(--color-text-tertiary); cursor: pointer; }
.clear-btn:hover { color: var(--color-error); border-color: var(--color-error); }
.list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
.group-head { font-size: 10px; font-weight: 600; color: var(--color-text-tertiary); padding: 6px 4px 2px; text-transform: uppercase; letter-spacing: 0.5px; }
.item { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: var(--radius-sm); transition: background 0.1s; }
.item:hover { background: var(--color-bg-tertiary); }
.item.done { opacity: 0.5; }
.check-btn { width: 20px; height: 20px; border: 1.5px solid var(--color-border); border-radius: 50%; background: transparent; color: var(--color-text-tertiary); cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all 0.12s; }
.item.done .check-btn { border-color: var(--color-success); background: var(--color-success); color: #fff; }
.check-btn:hover { border-color: var(--color-accent); }
.item-text { flex: 1; font-size: 12px; color: var(--color-text-primary); cursor: default; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item.done .item-text { text-decoration: line-through; color: var(--color-text-tertiary); }
.pri { margin-right: 4px; }
.edit-input { flex: 1; padding: 2px 6px; border: 1px solid var(--color-accent); border-radius: 3px; font-size: 12px; background: var(--color-bg-primary); color: var(--color-text-primary); outline: none; }
.icon-btn { width: 20px; height: 20px; border: none; border-radius: 3px; background: transparent; color: var(--color-text-tertiary); cursor: pointer; display: flex; align-items: center; justify-content: center; opacity: 0; transition: opacity 0.1s; }
.item:hover .icon-btn { opacity: 1; }
.icon-btn:hover { background: var(--color-bg-tertiary); }
.icon-btn.del:hover { background: var(--color-error); color: #fff; }
.icon-btn.due-active { color: var(--color-accent); opacity: 1; }
.empty { text-align: center; padding: 30px; font-size: 12px; color: var(--color-text-tertiary); }
</style>
