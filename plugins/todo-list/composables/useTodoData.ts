// @author ixxxxoooo
// ToDo 数据层 — 侧栏导航、列表/看板、CRUD 与搜索

import type { TodoBoardColumn, TodoItem, TodoNavItem, TodoNavKey, TodoPriority, TodoViewMode } from '../types';
import { computed, inject, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { DEFAULT_GROUP } from '../constants';
import { cancelTodoReminder } from '../todoReminders';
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
  const newPriority = ref<TodoPriority>(0);
  /** 侧栏当前选中 */
  const activeNav = ref<TodoNavKey>('active');
  /** 列表 / 看板 */
  const viewMode = ref<TodoViewMode>('list');
  /** 搜索关键词 */
  const searchQuery = ref('');
  /** 当前选中卡片（高亮边框） */
  const selectedId = ref<string | null>(null);
  const editingId = ref<string | null>(null);
  const editText = ref('');
  /** 新建分组输入态 */
  const creatingGroup = ref(false);
  const newGroupName = ref('');
  /** 看板列内快速添加：当前展开的列 key */
  const quickAddColumn = ref<TodoNavKey | null>(null);
  const quickAddText = ref('');

  let focusInputFn: (() => void) | null = null;
  let focusGroupNameFn: (() => void) | null = null;
  let focusQuickAddFn: (() => void) | null = null;

  /** 注册外部聚焦回调 */
  function bindFocusHandlers(handlers: {
    focusInput?: () => void
    focusGroupName?: () => void
    focusQuickAdd?: () => void
  }): void {
    focusInputFn = handlers.focusInput ?? null;
    focusGroupNameFn = handlers.focusGroupName ?? null;
    focusQuickAddFn = handlers.focusQuickAdd ?? null;
  }

  /** 自定义分组名列表（不含默认分组语义的智能列表） */
  const customGroups = computed(() => {
    const set = new Set(items.value.map(i => i.group).filter(Boolean));
    return Array.from(set)
      .filter(g => g !== DEFAULT_GROUP)
      .sort((a, b) => a.localeCompare(b, 'zh'));
  });

  /** 显示分组名称 */
  function groupLabel(group: string): string {
    return group === DEFAULT_GROUP ? t('todoList.defaultGroup') : group;
  }

  /** 解析导航键对应的目标分组（用于新增） */
  function navTargetGroup(nav: TodoNavKey): string {
    if (nav.startsWith('group:'))
      return nav.slice('group:'.length);
    return DEFAULT_GROUP;
  }

  /** 侧栏导航项 */
  const navItems = computed((): TodoNavItem[] => {
    const smart: TodoNavItem[] = [
      {
        key: 'active',
        label: t('todoList.pending'),
        count: items.value.filter(i => !i.done).length,
      },
      {
        key: 'done',
        label: t('todoList.completed'),
        count: items.value.filter(i => i.done).length,
      },
      {
        key: 'overdue',
        label: t('todoList.overdue'),
        count: items.value.filter(i => isOverdue(i)).length,
      },
    ];
    const groups: TodoNavItem[] = [
      {
        key: `group:${DEFAULT_GROUP}`,
        label: groupLabel(DEFAULT_GROUP),
        count: items.value.filter(i => i.group === DEFAULT_GROUP).length,
        isGroup: true,
      },
      ...customGroups.value.map(g => ({
        key: `group:${g}` as TodoNavKey,
        label: g,
        count: items.value.filter(i => i.group === g).length,
        isGroup: true,
      })),
    ];
    return [...smart, ...groups];
  });

  /** 按搜索过滤 */
  function applySearch(list: TodoItem[]): TodoItem[] {
    const q = searchQuery.value.trim().toLowerCase();
    if (!q)
      return list;
    return list.filter(i => i.text.toLowerCase().includes(q) || i.group.toLowerCase().includes(q));
  }

  /** 按导航键取列表 */
  function itemsForNav(nav: TodoNavKey): TodoItem[] {
    let list = [...items.value];
    if (nav === 'active') {
      list = list.filter(i => !i.done);
    }
    else if (nav === 'done') {
      list = list.filter(i => i.done);
    }
    else if (nav === 'overdue') {
      list = list.filter(i => isOverdue(i));
    }
    else if (nav.startsWith('group:')) {
      const g = nav.slice('group:'.length);
      list = list.filter(i => i.group === g);
    }
    return sortItems(applySearch(list));
  }

  /** 当前列表视图数据 */
  const filtered = computed(() => itemsForNav(activeNav.value));

  /** 看板列（待处理 / 已完成 / 各分组） */
  const boardColumns = computed((): TodoBoardColumn[] => {
    const cols: TodoBoardColumn[] = [
      {
        key: 'active',
        label: t('todoList.pending'),
        items: itemsForNav('active'),
        targetGroup: DEFAULT_GROUP,
      },
      {
        key: 'done',
        label: t('todoList.completed'),
        items: itemsForNav('done'),
        targetGroup: DEFAULT_GROUP,
      },
    ];
    for (const g of [DEFAULT_GROUP, ...customGroups.value]) {
      const key = `group:${g}` as TodoNavKey;
      cols.push({
        key,
        label: groupLabel(g),
        items: itemsForNav(key),
        targetGroup: g,
      });
    }
    return cols;
  });

  /** 当前主区标题 */
  const currentTitle = computed(() => {
    const hit = navItems.value.find(n => n.key === activeNav.value);
    return hit?.label ?? t('todoList.pending');
  });

  /** 从 pluginData 恢复（拷贝，避免与 pluginData 共享同一数组引用） */
  function loadData(): void {
    if (Array.isArray(pluginData.items))
      items.value = (pluginData.items as TodoItem[]).map(i => ({ ...i }));
    if (pluginData.viewMode === 'list' || pluginData.viewMode === 'board')
      viewMode.value = pluginData.viewMode;
    if (typeof pluginData.activeNav === 'string' && pluginData.activeNav)
      activeNav.value = pluginData.activeNav as TodoNavKey;
  }

  /** 保存（写入拷贝，防止后续外部覆盖污染内存列表） */
  function saveData(): void {
    pluginData.items = items.value.map(i => ({ ...i }));
    pluginData.viewMode = viewMode.value;
    pluginData.activeNav = activeNav.value;
  }

  /** 切换侧栏 */
  function selectNav(key: TodoNavKey): void {
    activeNav.value = key;
    selectedId.value = null;
    saveData();
  }

  /** 切换视图模式 */
  function setViewMode(mode: TodoViewMode): void {
    viewMode.value = mode;
    saveData();
  }

  /** 选中卡片 */
  function selectItem(id: string): void {
    selectedId.value = id;
  }

  /** 向指定分组添加待办 */
  function addItemToGroup(group: string, text?: string): void {
    const value = (text ?? newText.value).trim();
    if (!value)
      return;
    items.value.push({
      id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: value,
      done: false,
      priority: newPriority.value,
      group: group || DEFAULT_GROUP,
      createdAt: Date.now(),
    });
    newText.value = '';
    newPriority.value = 0;
    quickAddText.value = '';
    quickAddColumn.value = null;
    // 若当前在「已完成」，切到待处理以便看到新任务
    if (activeNav.value === 'done')
      activeNav.value = 'active';
    saveData();
    nextTick(() => focusInputFn?.());
  }

  /** 列表视图添加（落到当前分组或默认） */
  function addItem(): void {
    const group = activeNav.value.startsWith('group:') ? navTargetGroup(activeNav.value) : DEFAULT_GROUP;
    addItemToGroup(group);
  }

  /** 打开看板列快速添加 */
  function openQuickAdd(col: TodoNavKey): void {
    if (col === 'done')
      return;
    if (quickAddColumn.value === col) {
      quickAddColumn.value = null;
      quickAddText.value = '';
      return;
    }
    quickAddColumn.value = col;
    quickAddText.value = '';
    nextTick(() => focusQuickAddFn?.());
  }

  /** 关闭看板快速添加 */
  function closeQuickAdd(): void {
    quickAddColumn.value = null;
    quickAddText.value = '';
  }

  /** 提交看板快速添加 */
  function submitQuickAdd(col: TodoBoardColumn): void {
    addItemToGroup(col.targetGroup, quickAddText.value);
  }

  function toggleDone(item: TodoItem): void {
    item.done = !item.done;
    if (item.done) {
      item.reminded = true;
      void cancelTodoReminder(item.id);
    }
    saveData();
  }

  function removeItem(id: string, onRemove?: (id: string) => void): void {
    items.value = items.value.filter(i => i.id !== id);
    if (selectedId.value === id)
      selectedId.value = null;
    onRemove?.(id);
    saveData();
    void cancelTodoReminder(id);
  }

  function clearDone(): void {
    const removed = items.value.filter(i => i.done);
    items.value = items.value.filter(i => !i.done);
    saveData();
    for (const item of removed) void cancelTodoReminder(item.id);
  }

  function cyclePriority(item: TodoItem): void {
    item.priority = ((item.priority + 1) % 3) as TodoPriority;
    saveData();
  }

  function setNewPriority(p: TodoPriority): void {
    newPriority.value = p;
  }

  function startEdit(item: TodoItem): void {
    editingId.value = item.id;
    editText.value = item.text;
    selectedId.value = item.id;
  }

  function cancelEdit(): void {
    editingId.value = null;
    editText.value = '';
  }

  function saveEdit(item: TodoItem): void {
    if (editText.value.trim())
      item.text = editText.value.trim();
    editingId.value = null;
    saveData();
  }

  /** 开始新建分组 */
  function startCreateGroup(): void {
    creatingGroup.value = true;
    newGroupName.value = '';
    nextTick(() => focusGroupNameFn?.());
  }

  /** 确认新建分组并切过去 */
  function confirmNewGroup(): void {
    const name = newGroupName.value.trim();
    if (!name)
      return;
    creatingGroup.value = false;
    newGroupName.value = '';
    activeNav.value = `group:${name}`;
    saveData();
  }

  function cancelNewGroup(): void {
    creatingGroup.value = false;
    newGroupName.value = '';
  }

  watch(creatingGroup, (val) => {
    if (val)
      nextTick(() => focusGroupNameFn?.());
  });

  // 同步 hydrate，避免 onMounted 前误 save 空列表，以及首屏空白
  loadData();

  return {
    items,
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
    customGroups,
    filtered,
    boardColumns,
    currentTitle,
    groupLabel,
    bindFocusHandlers,
    loadData,
    saveData,
    selectNav,
    setViewMode,
    selectItem,
    addItem,
    addItemToGroup,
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
    focusInput: () => focusInputFn?.(),
  };
}
