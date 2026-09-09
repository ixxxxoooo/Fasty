// @author ixxxxoooo
// ToDo 截止时间 — 提醒预设、自定义时间与显示格式化

import type { Ref } from 'vue';
import type { TodoItem } from '../types';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatDue, isDueToday, isOverdue, toDatetimeLocal } from '../todoUtils';

interface UseTodoDueOptions {
  items: Ref<TodoItem[]>
  saveData: () => void
}

export function useTodoDue(options: UseTodoDueOptions) {
  const { items: _items, saveData } = options;
  const { t } = useI18n();

  /** 当前展开提醒设置面板的待办 id */
  const dueEditorId = ref<string | null>(null);
  /** 自定义截止时间（datetime-local 值） */
  const customDue = ref('');

  /** 提醒预设（相对当前时刻） */
  const duePresets = computed(() => [
    { key: 'in30Min', label: t('todoList.in30Min'), offset: 30 * 60 * 1000 },
    { key: 'in1Hour', label: t('todoList.in1Hour'), offset: 60 * 60 * 1000 },
    { key: 'in3Hours', label: t('todoList.in3Hours'), offset: 3 * 60 * 60 * 1000 },
  ]);

  /** 打开/关闭提醒设置面板，并预填自定义时间 */
  function toggleDueEditor(item: TodoItem): void {
    if (dueEditorId.value === item.id) {
      dueEditorId.value = null;
      return;
    }
    dueEditorId.value = item.id;
    customDue.value = toDatetimeLocal(item.dueAt ?? Date.now() + 60 * 60 * 1000);
  }

  /** 设置相对提醒（如 30 分钟后） */
  function setDueOffset(item: TodoItem, offset: number): void {
    item.dueAt = Date.now() + offset;
    item.reminded = false;
    dueEditorId.value = null;
    saveData();
  }

  /** 设置「今天 18:00」 */
  function setDueToday(item: TodoItem): void {
    const d = new Date();
    d.setHours(18, 0, 0, 0);
    item.dueAt = d.getTime();
    item.reminded = false;
    dueEditorId.value = null;
    saveData();
  }

  /** 设置「明天 09:00」 */
  function setDueTomorrow(item: TodoItem): void {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    item.dueAt = d.getTime();
    item.reminded = false;
    dueEditorId.value = null;
    saveData();
  }

  /** 应用自定义截止时间 */
  function applyCustomDue(item: TodoItem): void {
    if (!customDue.value)
      return;
    const ts = new Date(customDue.value).getTime();
    if (!Number.isFinite(ts))
      return;
    item.dueAt = ts;
    item.reminded = false;
    dueEditorId.value = null;
    saveData();
  }

  /** 清除截止时间 */
  function clearDue(item: TodoItem): void {
    item.dueAt = undefined;
    item.reminded = false;
    dueEditorId.value = null;
    saveData();
  }

  /** 删除待办时关闭对应提醒面板 */
  function onItemRemoved(id: string): void {
    if (dueEditorId.value === id)
      dueEditorId.value = null;
  }

  /** 格式化截止时间显示（模板用） */
  function formatDueLabel(item: TodoItem): string {
    return formatDue(item, t);
  }

  return {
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
  };
}
