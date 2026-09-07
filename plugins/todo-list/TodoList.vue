<!-- @author ixxxxoooo -->
<!-- ToDo 待办 — 分组、优先级、截止时间与到期提醒 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, inject, nextTick } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import {
  Plus, Trash2, Check, Circle, Star, Bell, BellOff, Clock,
} from 'lucide-vue-next';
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
  /** 截止时间戳（毫秒） */
  dueAt?: number;
  /** 是否已发送过提醒 */
  reminded?: boolean;
}

/**
 * 插件数据共享容器 — PluginView 提供的是 reactive 对象（非 Ref）
 * 通过直接读写属性实现持久化
 */
const pluginData = inject<Record<string, any>>('pluginData', {});
const items = ref<TodoItem[]>([]);
const newText = ref('');
const newGroup = ref(DEFAULT_GROUP);
const newPriority = ref<0 | 1 | 2>(0);
/** 是否处于「新建分组」输入态 */
const creatingGroup = ref(false);
const newGroupName = ref('');
const filter = ref<'all' | 'active' | 'done'>('all');
const inputRef = ref<HTMLInputElement | null>(null);
const editingId = ref<string | null>(null);
const editText = ref('');

/** 当前展开提醒设置面板的待办 id */
const dueEditorId = ref<string | null>(null);
/** 自定义截止时间（datetime-local 值） */
const customDue = ref('');

/** 现有分组列表（默认分组置顶） */
const groups = computed(() => {
  const set = new Set(items.value.map((i) => i.group).filter(Boolean));
  return [DEFAULT_GROUP, ...Array.from(set).filter((g) => g !== DEFAULT_GROUP)];
});

/** 显示分组名称（默认分组走 i18n） */
function groupLabel(group: string): string {
  return group === DEFAULT_GROUP ? t('todoList.defaultGroup') : group;
}

/** 分组下拉选项（含“新建分组”触发项） */
const groupOptions = computed(() => [
  ...groups.value.map((g) => ({ value: g, label: groupLabel(g) })),
  { value: '__new__', label: t('todoList.newGroup') },
]);

/** 当前应使用的分组（新建输入态返回新分组名，否则返回选中分组） */
const effectiveGroup = computed(() => {
  if (creatingGroup.value) {
    return newGroupName.value.trim() || DEFAULT_GROUP;
  }
  return newGroup.value;
});

/** 到期 / 逾期状态 */
function isOverdue(item: TodoItem): boolean {
  return !item.done && !!item.dueAt && item.dueAt < Date.now();
}

/** 是否今天到期（未逾期且到期日等于今天） */
function isDueToday(item: TodoItem): boolean {
  if (!item.dueAt || isOverdue(item)) return false;
  const now = new Date();
  const due = new Date(item.dueAt);
  return (
    now.getFullYear() === due.getFullYear() &&
    now.getMonth() === due.getMonth() &&
    now.getDate() === due.getDate()
  );
}

/** 排序：未完成优先 → 逾期置顶 → 截止时间近优先 → 优先级高 → 新建在前 */
function sortItems(list: TodoItem[]): TodoItem[] {
  return [...list].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const aOver = isOverdue(a) ? 0 : 1;
    const bOver = isOverdue(b) ? 0 : 1;
    if (aOver !== bOver) return aOver - bOver;
    const aDue = a.dueAt ?? Number.MAX_SAFE_INTEGER;
    const bDue = b.dueAt ?? Number.MAX_SAFE_INTEGER;
    if (aDue !== bDue) return aDue - bDue;
    if (a.priority !== b.priority) return b.priority - a.priority;
    return b.createdAt - a.createdAt;
  });
}

/** 按当前过滤条件过滤并排序 */
const filtered = computed(() => {
  let list = [...items.value];
  if (filter.value === 'active') list = list.filter((i) => !i.done);
  if (filter.value === 'done') list = list.filter((i) => i.done);
  return sortItems(list);
});

/** 按分组聚合（保持顺序） */
const groupedItems = computed(() => {
  const map: Record<string, TodoItem[]> = {};
  for (const item of filtered.value) {
    (map[item.group] ??= []).push(item);
  }
  return map;
});

/** 各过滤标签数量 */
const counts = computed(() => ({
  all: items.value.length,
  active: items.value.filter((i) => !i.done).length,
  done: items.value.filter((i) => i.done).length,
}));

/** 逾期数量（用于提醒角标） */
const overdueCount = computed(() => items.value.filter((i) => isOverdue(i)).length);

/** 从 pluginData 恢复数据 */
function loadData() {
  if (Array.isArray(pluginData.items)) {
    items.value = pluginData.items as TodoItem[];
  }
}

/** 保存数据到 pluginData（自动持久化） */
function saveData() {
  pluginData.items = items.value;
}

/** 添加待办 */
function addItem() {
  const text = newText.value.trim();
  if (!text) return;
  const group = effectiveGroup.value;
  items.value.push({
    id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    done: false,
    priority: newPriority.value,
    group,
    createdAt: Date.now(),
  });
  newText.value = '';
  newPriority.value = 0;
  // 新建分组完成后复位
  if (creatingGroup.value) {
    creatingGroup.value = false;
    newGroupName.value = '';
    newGroup.value = group;
  }
  saveData();
  nextTick(() => inputRef.value?.focus());
}

/** 切换完成状态 */
function toggleDone(item: TodoItem) {
  item.done = !item.done;
  if (item.done) {
    item.reminded = true;
  }
  saveData();
}

/** 删除待办 */
function removeItem(id: string) {
  items.value = items.value.filter((i) => i.id !== id);
  if (dueEditorId.value === id) dueEditorId.value = null;
  saveData();
}

/** 清除已完成 */
function clearDone() {
  items.value = items.value.filter((i) => !i.done);
  saveData();
}

/** 循环切换优先级（0 → 1 → 2 → 0） */
function cyclePriority(item: TodoItem) {
  item.priority = ((item.priority + 1) % 3) as 0 | 1 | 2;
  saveData();
}

/** 开始编辑 */
function startEdit(item: TodoItem) {
  editingId.value = item.id;
  editText.value = item.text;
}

/** 保存编辑 */
function saveEdit(item: TodoItem) {
  if (editText.value.trim()) item.text = editText.value.trim();
  editingId.value = null;
  saveData();
}

/** 新建分组切换：选中 __new__ 时进入输入态 */
function onGroupChange(value: string | number) {
  if (value === '__new__') {
    creatingGroup.value = true;
    newGroupName.value = '';
  } else {
    creatingGroup.value = false;
  }
}

/** 确认新建分组 */
function confirmNewGroup() {
  if (creatingGroup.value && newGroupName.value.trim()) {
    newGroup.value = newGroupName.value.trim();
    creatingGroup.value = false;
  }
}

/** 取消新建分组 */
function cancelNewGroup() {
  creatingGroup.value = false;
  newGroupName.value = '';
  newGroup.value = DEFAULT_GROUP;
}

/** 提醒预设（相对当前时刻） */
const duePresets = computed(() => [
  { key: 'in30Min', label: t('todoList.in30Min'), offset: 30 * 60 * 1000 },
  { key: 'in1Hour', label: t('todoList.in1Hour'), offset: 60 * 60 * 1000 },
  { key: 'in3Hours', label: t('todoList.in3Hours'), offset: 3 * 60 * 60 * 1000 },
]);

/** 打开/关闭提醒设置面板，并预填自定义时间 */
function toggleDueEditor(item: TodoItem) {
  if (dueEditorId.value === item.id) {
    dueEditorId.value = null;
    return;
  }
  dueEditorId.value = item.id;
  customDue.value = toDatetimeLocal(item.dueAt ?? Date.now() + 60 * 60 * 1000);
}

/** 设置相对提醒（如 30 分钟后） */
function setDueOffset(item: TodoItem, offset: number) {
  item.dueAt = Date.now() + offset;
  item.reminded = false;
  dueEditorId.value = null;
  saveData();
}

/** 设置「今天 18:00」 */
function setDueToday(item: TodoItem) {
  const d = new Date();
  d.setHours(18, 0, 0, 0);
  item.dueAt = d.getTime();
  item.reminded = false;
  dueEditorId.value = null;
  saveData();
}

/** 设置「明天 09:00」 */
function setDueTomorrow(item: TodoItem) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  item.dueAt = d.getTime();
  item.reminded = false;
  dueEditorId.value = null;
  saveData();
}

/** 应用自定义截止时间 */
function applyCustomDue(item: TodoItem) {
  if (!customDue.value) return;
  const ts = new Date(customDue.value).getTime();
  if (!Number.isFinite(ts)) return;
  item.dueAt = ts;
  item.reminded = false;
  dueEditorId.value = null;
  saveData();
}

/** 清除截止时间 */
function clearDue(item: TodoItem) {
  item.dueAt = undefined;
  item.reminded = false;
  dueEditorId.value = null;
  saveData();
}

/**
 * 时间戳 → datetime-local 值（YYYY-MM-DDTHH:mm，本地时区）
 * @param ts 毫秒时间戳
 * @returns 表单值
 */
function toDatetimeLocal(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 格式化截止时间显示
 * @param item 待办项
 * @returns 相对或绝对时间文本
 */
function formatDue(item: TodoItem): string {
  if (!item.dueAt) return '';
  const diff = item.dueAt - Date.now();
  const abs = Math.abs(diff);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  // 已逾期
  if (diff < 0) {
    if (abs < minute) return t('todoList.overdue');
    if (abs < hour) return `${t('todoList.overdue')} ${Math.max(1, Math.floor(abs / minute))}${t('todoList.minuteShort')}`;
    if (abs < day) return `${t('todoList.overdue')} ${Math.max(1, Math.floor(abs / hour))}${t('todoList.hourShort')}`;
    return `${t('todoList.overdue')} ${Math.max(1, Math.floor(abs / day))}${t('todoList.dayShort')}`;
  }

  // 未来
  if (abs < minute) return t('todoList.justNow');
  if (abs < hour) return `${Math.max(1, Math.floor(abs / minute))}${t('todoList.minuteShort')}`;
  if (abs < day) {
    if (isDueToday(item)) {
      return t('todoList.dueToday');
    }
    return `${Math.max(1, Math.floor(abs / hour))}${t('todoList.hourShort')}`;
  }

  // 超过一天显示绝对日期
  const d = new Date(item.dueAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 优先级标签与颜色 */
const priorityLabels = ['', '⭐', '🔥'];
const priorityColors = ['var(--color-text-tertiary)', '#f59e0b', '#ef4444'];
const priorityTooltips = ['', '重要', '紧急'];

/** 提醒检查定时器 */
let reminderTimer: ReturnType<typeof setInterval> | null = null;
/** 通知点击监听取消函数 */
let notifyUnlisten: (() => void) | null = null;

/**
 * 检查到期项并发送系统通知
 * 仅在到期时刻到达且未提醒时触发一次
 */
async function checkReminders() {
  const now = Date.now();
  for (const item of items.value) {
    if (item.done || !item.dueAt || item.reminded) continue;
    if (now >= item.dueAt) {
      try {
        await fasty.showNotificationWithId(
          t('todoList.reminderTitle'),
          item.text,
          `todo-${item.id}`,
        );
        item.reminded = true;
        saveData();
      } catch {
        // 忽略通知错误
      }
    }
  }
}

onMounted(async () => {
  loadData();
  nextTick(() => inputRef.value?.focus());

  // 每 15 秒检查一次到期项
  reminderTimer = setInterval(checkReminders, 15_000);
  void checkReminders();

  // 监听通知点击事件 — 标记对应待办为已完成
  notifyUnlisten = await listen<{ notificationId: string }>('notification-click', (event) => {
    const nid = event.payload.notificationId;
    if (nid.startsWith('todo-')) {
      const todoId = nid.replace('todo-', '');
      const item = items.value.find((i) => i.id === todoId);
      if (item && !item.done) {
        item.done = true;
        item.reminded = true;
        saveData();
      }
    }
  });
});

onUnmounted(() => {
  if (reminderTimer) clearInterval(reminderTimer);
  if (notifyUnlisten) notifyUnlisten();
});

/** 进入新建分组输入态时自动聚焦 */
watch(creatingGroup, (val) => {
  if (val) nextTick(() => newGroupNameRef.value?.focus());
});

/** 新建分组输入框引用 */
const newGroupNameRef = ref<HTMLInputElement | null>(null);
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
      <div v-if="creatingGroup" class="new-group-wrap">
        <input
          ref="newGroupNameRef"
          v-model="newGroupName"
          class="new-group-input"
          :placeholder="$t('todoList.newGroupPlaceholder')"
          @keydown.enter="confirmNewGroup"
          @keydown.escape="cancelNewGroup"
        />
        <button class="mini-btn primary" @click="confirmNewGroup">{{ $t('todoList.confirmGroup') }}</button>
        <button class="mini-btn" @click="cancelNewGroup">{{ $t('todoList.cancelGroup') }}</button>
      </div>
      <AppSelect
        v-else
        v-model="newGroup"
        :options="groupOptions"
        size="sm"
        @change="onGroupChange"
      />
      <button class="add-btn" @click="addItem" :disabled="!newText.trim()"><Plus :size="14" /></button>
    </div>

    <!-- 过滤标签 -->
    <div class="filter-row">
      <button :class="['ftab', { active: filter === 'all' }]" @click="filter = 'all'">{{ $t('todoList.all') }} ({{ counts.all }})</button>
      <button :class="['ftab', { active: filter === 'active' }]" @click="filter = 'active'">{{ $t('todoList.pending') }} ({{ counts.active }})</button>
      <button :class="['ftab', { active: filter === 'done' }]" @click="filter = 'done'">{{ $t('todoList.completed') }} ({{ counts.done }})</button>
      <span v-if="overdueCount > 0" class="overdue-badge">{{ $t('todoList.overdue') }} {{ overdueCount }}</span>
      <div style="flex:1" />
      <button v-if="counts.done > 0" class="clear-btn" @click="clearDone">{{ $t('todoList.clearCompleted') }}</button>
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
            :class="['item', {
              done: item.done,
              overdue: isOverdue(item),
              'due-today': isDueToday(item),
            }]"
          >
            <button class="check-btn" @click="toggleDone(item)">
              <Check v-if="item.done" :size="12" /><Circle v-else :size="12" />
            </button>

            <template v-if="editingId === item.id">
              <input
                v-model="editText"
                class="edit-input"
                @keydown.enter="saveEdit(item)"
                @keydown.escape="editingId = null"
                @blur="saveEdit(item)"
                autofocus
              />
            </template>
            <template v-else>
              <span class="item-text" @dblclick="startEdit(item)">
                <span v-if="item.priority > 0" class="pri" :style="{ color: priorityColors[item.priority] }">{{ priorityLabels[item.priority] }}</span>
                {{ item.text }}
              </span>
            </template>

            <!-- 截止时间标签 -->
            <button
              v-if="item.dueAt"
              class="due-chip"
              :class="{ overdue: isOverdue(item), 'due-today': isDueToday(item) }"
              :title="`${$t('todoList.due')}: ${new Date(item.dueAt).toLocaleString()}`"
              @click="toggleDueEditor(item)"
            >
              <Clock :size="9" />
              {{ formatDue(item) }}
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
            <button class="icon-btn" :title="priorityTooltips[item.priority] || $t('todoList.priority')" @click="cyclePriority(item)">
              <Star :size="11" :style="{ color: priorityColors[item.priority] }" />
            </button>
            <button class="icon-btn del" @click="removeItem(item.id)" :title="$t('common.delete')"><Trash2 :size="11" /></button>
          </div>

          <!-- 提醒时间设置面板 -->
          <div v-if="dueEditorId === item.id" class="due-panel">
            <div class="due-presets">
              <button
                v-for="p in duePresets"
                :key="p.key"
                class="due-preset-btn"
                @click="setDueOffset(item, p.offset)"
              >
                {{ p.label }}
              </button>
              <button class="due-preset-btn" @click="setDueToday(item)">{{ $t('todoList.today6pm') }}</button>
              <button class="due-preset-btn" @click="setDueTomorrow(item)">{{ $t('todoList.tomorrow9am') }}</button>
            </div>
            <div class="due-custom">
              <input v-model="customDue" type="datetime-local" class="due-input" />
              <button class="mini-btn primary" @click="applyCustomDue(item)">{{ $t('todoList.customDue') }}</button>
              <button class="mini-btn danger" @click="clearDue(item)">{{ $t('todoList.clearDue') }}</button>
            </div>
          </div>
        </div>
      </template>
      <div v-if="!filtered.length" class="empty">{{ filter === 'done' ? $t('todoList.noDone') : $t('todoList.emptyHint') }}</div>
    </div>
  </div>
</template>

<style scoped>
.todo-list { display: flex; flex-direction: column; height: 100%; overflow: hidden; padding: 10px; gap: 8px; }
.add-bar { display: flex; gap: 6px; align-items: center; }
.add-input { flex: 1; padding: 7px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md); font-size: 12px; background: var(--color-bg-primary); color: var(--color-text-primary); outline: none; min-width: 0; }
.add-input:focus { border-color: var(--color-accent); }
.new-group-wrap { display: flex; gap: 4px; align-items: center; flex: 1; min-width: 0; }
.new-group-input { flex: 1; min-width: 0; padding: 5px 8px; border: 1px solid var(--color-accent); border-radius: var(--radius-sm); font-size: 11px; background: var(--color-bg-primary); color: var(--color-text-primary); outline: none; }
.mini-btn { padding: 4px 8px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-bg-primary); color: var(--color-text-secondary); font-size: 10px; cursor: pointer; white-space: nowrap; flex-shrink: 0; }
.mini-btn:hover { background: var(--color-bg-tertiary); }
.mini-btn.primary { border-color: var(--color-accent); color: var(--color-accent); }
.mini-btn.danger { border-color: var(--color-error); color: var(--color-error); }
.add-btn { width: 32px; height: 32px; border: 1px solid var(--color-accent); border-radius: var(--radius-md); background: var(--color-accent); color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.add-btn:hover:not(:disabled) { opacity: 0.9; }
.add-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.filter-row { display: flex; gap: 4px; align-items: center; }
.ftab { padding: 3px 8px; border: none; border-radius: 10px; background: transparent; font-size: 10px; color: var(--color-text-tertiary); cursor: pointer; }
.ftab:hover { background: var(--color-bg-tertiary); }
.ftab.active { background: var(--color-accent); color: #fff; }
.overdue-badge { font-size: 9px; padding: 1px 6px; border-radius: 8px; background: color-mix(in srgb, var(--color-error) 12%, transparent); color: var(--color-error); font-weight: 600; }
.clear-btn { padding: 2px 8px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: transparent; font-size: 9px; color: var(--color-text-tertiary); cursor: pointer; }
.clear-btn:hover { color: var(--color-error); border-color: var(--color-error); }
.list { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
.group-head { font-size: 10px; font-weight: 600; color: var(--color-text-tertiary); padding: 6px 4px 2px; display: flex; align-items: center; gap: 6px; }
.group-count { font-size: 9px; color: var(--color-text-quaternary, var(--color-text-tertiary)); }
.item { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: var(--radius-sm); transition: background 0.1s; }
.item:hover { background: var(--color-bg-tertiary); }
.item.done { opacity: 0.5; }
.item.overdue { background: color-mix(in srgb, var(--color-error) 5%, transparent); }
.check-btn { width: 20px; height: 20px; border: 1.5px solid var(--color-border); border-radius: 50%; background: transparent; color: var(--color-text-tertiary); cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all 0.12s; }
.item.done .check-btn { border-color: var(--color-success); background: var(--color-success); color: #fff; }
.check-btn:hover { border-color: var(--color-accent); }
.item-text { flex: 1; font-size: 12px; color: var(--color-text-primary); cursor: default; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item.done .item-text { text-decoration: line-through; color: var(--color-text-tertiary); }
.pri { margin-right: 4px; }
.edit-input { flex: 1; padding: 2px 6px; border: 1px solid var(--color-accent); border-radius: 3px; font-size: 12px; background: var(--color-bg-primary); color: var(--color-text-primary); outline: none; min-width: 0; }
.due-chip { display: inline-flex; align-items: center; gap: 3px; padding: 1px 6px; border: none; border-radius: 8px; background: var(--color-bg-tertiary); color: var(--color-text-secondary); font-size: 9px; cursor: pointer; flex-shrink: 0; white-space: nowrap; }
.due-chip.overdue { background: color-mix(in srgb, var(--color-error) 12%, transparent); color: var(--color-error); font-weight: 600; }
.due-chip.due-today { background: color-mix(in srgb, var(--color-warning) 14%, transparent); color: var(--color-warning); }
.icon-btn { width: 20px; height: 20px; border: none; border-radius: 3px; background: transparent; color: var(--color-text-tertiary); cursor: pointer; display: flex; align-items: center; justify-content: center; opacity: 0; transition: opacity 0.1s; flex-shrink: 0; }
.item:hover .icon-btn, .icon-btn.active { opacity: 1; }
.icon-btn:hover { background: var(--color-bg-tertiary); }
.icon-btn.del:hover { background: var(--color-error); color: #fff; }
.due-panel { display: flex; flex-direction: column; gap: 6px; padding: 8px; margin: 2px 0 6px; background: var(--color-bg-secondary); border-radius: var(--radius-sm); }
.due-presets { display: flex; flex-wrap: wrap; gap: 4px; }
.due-preset-btn { padding: 3px 8px; border: 1px solid var(--color-border); border-radius: 8px; background: var(--color-bg-primary); color: var(--color-text-secondary); font-size: 10px; cursor: pointer; }
.due-preset-btn:hover { border-color: var(--color-accent); color: var(--color-accent); }
.due-custom { display: flex; gap: 4px; align-items: center; }
.due-input { flex: 1; min-width: 0; padding: 3px 6px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-bg-primary); color: var(--color-text-primary); font-size: 10px; }
.empty { text-align: center; padding: 30px; font-size: 12px; color: var(--color-text-tertiary); }
</style>