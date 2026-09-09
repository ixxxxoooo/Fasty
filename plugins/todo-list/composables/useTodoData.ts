// @author ixxxxoooo
// ToDo 数据层 — 列表 CRUD、分组、过滤与编辑

import type { TodoFilter, TodoItem } from '../types';
import { computed, inject, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { DEFAULT_GROUP } from '../constants';
import { isOverdue, sortItems } from '../todoUtils';

export function useTodoData() {
  const { t } = useI18n();

  /**
   * 插件数据共享容器 — PluginView 提供的是 reactive 对象（非 Ref）
   * 通过直接读写属性实现持久化
   */
  const pluginData = inject<Record<string, unknown>>('pluginData', {});

  const items = ref<TodoItem[]>([]);
  const newText = ref('');
  const newGroup = ref(DEFAULT_GROUP);
  const newPriority = ref<0 | 1 | 2>(0);
  /** 是否处于「新建分组」输入态 */
  const creatingGroup = ref(false);
  const newGroupName = ref('');
  const filter = ref<TodoFilter>('all');
  const inputRef = ref<HTMLInputElement | null>(null);
  const editingId = ref<string | null>(null);
  const editText = ref('');
  /** 新建分组输入框引用 */
  const newGroupNameRef = ref<HTMLInputElement | null>(null);

  /** 现有分组列表（默认分组置顶） */
  const groups = computed(() => {
    const set = new Set(items.value.map(i => i.group).filter(Boolean));
    return [DEFAULT_GROUP, ...Array.from(set).filter(g => g !== DEFAULT_GROUP)];
  });

  /** 显示分组名称（默认分组走 i18n） */
  function groupLabel(group: string): string {
    return group === DEFAULT_GROUP ? t('todoList.defaultGroup') : group;
  }

  /** 分组下拉选项（含“新建分组”触发项） */
  const groupOptions = computed(() => [
    ...groups.value.map(g => ({ value: g, label: groupLabel(g) })),
    { value: '__new__', label: t('todoList.newGroup') },
  ]);

  /** 当前应使用的分组（新建输入态返回新分组名，否则返回选中分组） */
  const effectiveGroup = computed(() => {
    if (creatingGroup.value) {
      return newGroupName.value.trim() || DEFAULT_GROUP;
    }
    return newGroup.value;
  });

  /** 按当前过滤条件过滤并排序 */
  const filtered = computed(() => {
    let list = [...items.value];
    if (filter.value === 'active')
      list = list.filter(i => !i.done);
    if (filter.value === 'done')
      list = list.filter(i => i.done);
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
    active: items.value.filter(i => !i.done).length,
    done: items.value.filter(i => i.done).length,
  }));

  /** 逾期数量（用于提醒角标） */
  const overdueCount = computed(() => items.value.filter(i => isOverdue(i)).length);

  /** 从 pluginData 恢复数据 */
  function loadData(): void {
    if (Array.isArray(pluginData.items)) {
      items.value = pluginData.items as TodoItem[];
    }
  }

  /** 保存数据到 pluginData（自动持久化） */
  function saveData(): void {
    pluginData.items = items.value;
  }

  /** 添加待办 */
  function addItem(): void {
    const text = newText.value.trim();
    if (!text)
      return;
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
  function toggleDone(item: TodoItem): void {
    item.done = !item.done;
    if (item.done) {
      item.reminded = true;
    }
    saveData();
  }

  /** 删除待办 */
  function removeItem(id: string, onRemove?: (id: string) => void): void {
    items.value = items.value.filter(i => i.id !== id);
    onRemove?.(id);
    saveData();
  }

  /** 清除已完成 */
  function clearDone(): void {
    items.value = items.value.filter(i => !i.done);
    saveData();
  }

  /** 循环切换优先级（0 → 1 → 2 → 0） */
  function cyclePriority(item: TodoItem): void {
    item.priority = ((item.priority + 1) % 3) as 0 | 1 | 2;
    saveData();
  }

  /** 开始编辑 */
  function startEdit(item: TodoItem): void {
    editingId.value = item.id;
    editText.value = item.text;
  }

  /** 保存编辑 */
  function saveEdit(item: TodoItem): void {
    if (editText.value.trim())
      item.text = editText.value.trim();
    editingId.value = null;
    saveData();
  }

  /** 新建分组切换：选中 __new__ 时进入输入态 */
  function onGroupChange(value: string | number): void {
    if (value === '__new__') {
      creatingGroup.value = true;
      newGroupName.value = '';
    }
    else {
      creatingGroup.value = false;
    }
  }

  /** 确认新建分组 */
  function confirmNewGroup(): void {
    if (creatingGroup.value && newGroupName.value.trim()) {
      newGroup.value = newGroupName.value.trim();
      creatingGroup.value = false;
    }
  }

  /** 取消新建分组 */
  function cancelNewGroup(): void {
    creatingGroup.value = false;
    newGroupName.value = '';
    newGroup.value = DEFAULT_GROUP;
  }

  /** 进入新建分组输入态时自动聚焦 */
  watch(creatingGroup, (val) => {
    if (val)
      nextTick(() => newGroupNameRef.value?.focus());
  });

  return {
    items,
    newText,
    newGroup,
    newPriority,
    creatingGroup,
    newGroupName,
    filter,
    inputRef,
    editingId,
    editText,
    newGroupNameRef,
    groups,
    groupLabel,
    groupOptions,
    effectiveGroup,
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
  };
}
