// @author ixxxxoooo
// ToDo 截止时间与提醒 — 预设、提前提醒、稍后提醒；同步系统 reminders API

import type { Ref } from 'vue';
import type { TodoItem } from '../types';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { REMIND_BEFORE_PRESETS, SNOOZE_PRESETS } from '../constants';
import { cancelTodoReminder, scheduleTodoReminder } from '../todoReminders';
import { formatDue, getRemindAt, hasReminder, isDueToday, isOverdue, toDatetimeLocal } from '../todoUtils';

interface UseTodoDueOptions {
  items: Ref<TodoItem[]>
  saveData: () => void
}

/**
 * 写入截止时间并重置提醒状态
 */
function applyDue(item: TodoItem, dueAt: number, remindBeforeMs?: number): void {
  item.dueAt = dueAt;
  item.remindBeforeMs = remindBeforeMs ?? item.remindBeforeMs ?? 0;
  item.remindAt = undefined;
  item.reminded = false;
}

export function useTodoDue(options: UseTodoDueOptions) {
  const { saveData } = options;
  const { t } = useI18n();

  /** 当前展开提醒设置面板的待办 id */
  const dueEditorId = ref<string | null>(null);
  /** 自定义截止时间（datetime-local 值） */
  const customDue = ref('');
  /** 面板内选中的提前提醒偏移 */
  const selectedRemindBefore = ref(0);

  /** 提醒预设（相对当前时刻） */
  const duePresets = computed(() => [
    { key: 'in30Min', label: t('todoList.in30Min'), offset: 30 * 60 * 1000 },
    { key: 'in1Hour', label: t('todoList.in1Hour'), offset: 60 * 60 * 1000 },
    { key: 'in3Hours', label: t('todoList.in3Hours'), offset: 3 * 60 * 60 * 1000 },
  ]);

  /** 提前提醒选项 */
  const remindBeforeOptions = computed(() =>
    REMIND_BEFORE_PRESETS.map(p => ({
      key: p.key,
      ms: p.ms,
      label: t(`todoList.${p.key}`),
    })),
  );

  /** 稍后提醒选项 */
  const snoozeOptions = computed(() =>
    SNOOZE_PRESETS.map(p => ({
      key: p.key,
      ms: p.ms,
      label: t(`todoList.${p.key}`),
    })),
  );

  /** 持久化并同步系统提醒 */
  function persistAndSync(item: TodoItem): void {
    saveData();
    void scheduleTodoReminder(item, t('todoList.reminderTitle'));
  }

  /** 打开/关闭提醒设置面板，并预填自定义时间 */
  function toggleDueEditor(item: TodoItem): void {
    if (dueEditorId.value === item.id) {
      dueEditorId.value = null;
      return;
    }
    dueEditorId.value = item.id;
    customDue.value = toDatetimeLocal(item.dueAt ?? Date.now() + 60 * 60 * 1000);
    selectedRemindBefore.value = item.remindBeforeMs ?? 0;
  }

  /** 设置相对提醒（如 30 分钟后） */
  function setDueOffset(item: TodoItem, offset: number): void {
    applyDue(item, Date.now() + offset, selectedRemindBefore.value);
    dueEditorId.value = null;
    persistAndSync(item);
  }

  /** 设置「今天 18:00」 */
  function setDueToday(item: TodoItem): void {
    const d = new Date();
    d.setHours(18, 0, 0, 0);
    if (d.getTime() <= Date.now())
      d.setDate(d.getDate() + 1);
    applyDue(item, d.getTime(), selectedRemindBefore.value);
    dueEditorId.value = null;
    persistAndSync(item);
  }

  /** 设置「明天 09:00」 */
  function setDueTomorrow(item: TodoItem): void {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    applyDue(item, d.getTime(), selectedRemindBefore.value);
    dueEditorId.value = null;
    persistAndSync(item);
  }

  /** 应用自定义截止时间 */
  function applyCustomDue(item: TodoItem): void {
    if (!customDue.value)
      return;
    const ts = new Date(customDue.value).getTime();
    if (!Number.isFinite(ts))
      return;
    applyDue(item, ts, selectedRemindBefore.value);
    dueEditorId.value = null;
    persistAndSync(item);
  }

  /** 仅更新提前提醒偏移（已有截止时间时） */
  function setRemindBefore(item: TodoItem, ms: number): void {
    selectedRemindBefore.value = ms;
    if (!item.dueAt)
      return;
    item.remindBeforeMs = ms;
    item.remindAt = undefined;
    item.reminded = false;
    persistAndSync(item);
  }

  /** 稍后提醒：推迟实际提醒时间，不清空截止时间 */
  function snooze(item: TodoItem, ms: number): void {
    let next: number;
    if (ms === -1) {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      next = d.getTime();
    }
    else {
      next = Date.now() + ms;
    }
    item.remindAt = next;
    item.reminded = false;
    if (!item.dueAt)
      item.dueAt = next;
    dueEditorId.value = null;
    persistAndSync(item);
  }

  /** 清除截止时间与提醒 */
  function clearDue(item: TodoItem): void {
    item.dueAt = undefined;
    item.remindAt = undefined;
    item.remindBeforeMs = undefined;
    item.reminded = false;
    dueEditorId.value = null;
    saveData();
    void cancelTodoReminder(item.id);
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
    getRemindAt,
    hasReminder,
    isOverdue,
    isDueToday,
  };
}
