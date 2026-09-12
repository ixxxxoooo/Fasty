// @author ixxxxoooo
// ToDo 待办纯函数工具 — 排序、到期判断、提醒时间与格式化

import type { TodoItem } from './types';

/**
 * 计算实际提醒触发时间
 * 优先使用 snooze 写入的 remindAt，否则为 dueAt - remindBeforeMs
 */
export function getRemindAt(item: TodoItem): number | undefined {
  if (item.remindAt != null && Number.isFinite(item.remindAt))
    return item.remindAt;
  if (!item.dueAt)
    return undefined;
  const before = item.remindBeforeMs ?? 0;
  return item.dueAt - Math.max(0, before);
}

/** 是否已到提醒触发点（未完成且未提醒） */
export function isReminderDue(item: TodoItem): boolean {
  if (item.done || item.reminded)
    return false;
  const at = getRemindAt(item);
  return at != null && Date.now() >= at;
}

/** 到期 / 逾期状态（相对截止时间） */
export function isOverdue(item: TodoItem): boolean {
  return !item.done && !!item.dueAt && item.dueAt < Date.now();
}

/** 是否今天到期（未逾期且到期日等于今天） */
export function isDueToday(item: TodoItem): boolean {
  if (!item.dueAt || isOverdue(item))
    return false;
  const now = new Date();
  const due = new Date(item.dueAt);
  return (
    now.getFullYear() === due.getFullYear() && now.getMonth() === due.getMonth() && now.getDate() === due.getDate()
  );
}

/** 是否已设置提醒（有截止或独立提醒时间） */
export function hasReminder(item: TodoItem): boolean {
  return getRemindAt(item) != null;
}

/** 排序：未完成优先 → 逾期置顶 → 截止时间近优先 → 优先级高 → 新建在前 */
export function sortItems(list: TodoItem[]): TodoItem[] {
  return [...list].sort((a, b) => {
    if (a.done !== b.done)
      return a.done ? 1 : -1;
    const aOver = isOverdue(a) ? 0 : 1;
    const bOver = isOverdue(b) ? 0 : 1;
    if (aOver !== bOver)
      return aOver - bOver;
    const aDue = a.dueAt ?? Number.MAX_SAFE_INTEGER;
    const bDue = b.dueAt ?? Number.MAX_SAFE_INTEGER;
    if (aDue !== bDue)
      return aDue - bDue;
    if (a.priority !== b.priority)
      return b.priority - a.priority;
    return b.createdAt - a.createdAt;
  });
}

/**
 * 按分组聚合为有序 Map（避免 `__proto__` 等键污染普通对象）
 */
export function groupItems(list: TodoItem[]): Map<string, TodoItem[]> {
  const map = new Map<string, TodoItem[]>();
  for (const item of list) {
    const key = item.group || '默认';
    const bucket = map.get(key);
    if (bucket)
      bucket.push(item);
    else map.set(key, [item]);
  }
  return map;
}

/**
 * 时间戳 → datetime-local 值（YYYY-MM-DDTHH:mm，本地时区）
 * @param ts 毫秒时间戳
 */
export function toDatetimeLocal(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 格式化截止时间显示
 * @param item 待办项
 * @param t i18n 翻译函数
 */
export function formatDue(item: TodoItem, t: (key: string) => string): string {
  if (!item.dueAt)
    return '';
  const diff = item.dueAt - Date.now();
  const abs = Math.abs(diff);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < 0) {
    if (abs < minute)
      return t('todoList.overdue');
    if (abs < hour)
      return `${t('todoList.overdue')} ${Math.max(1, Math.floor(abs / minute))}${t('todoList.minuteShort')}`;
    if (abs < day)
      return `${t('todoList.overdue')} ${Math.max(1, Math.floor(abs / hour))}${t('todoList.hourShort')}`;
    return `${t('todoList.overdue')} ${Math.max(1, Math.floor(abs / day))}${t('todoList.dayShort')}`;
  }

  if (abs < minute)
    return t('todoList.justNow');
  if (abs < hour)
    return `${Math.max(1, Math.floor(abs / minute))}${t('todoList.minuteShort')}`;
  if (abs < day) {
    if (isDueToday(item))
      return t('todoList.dueToday');
    return `${Math.max(1, Math.floor(abs / hour))}${t('todoList.hourShort')}`;
  }

  const d = new Date(item.dueAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 计算进度百分比（0–100）
 */
export function calcProgress(done: number, total: number): number {
  if (total <= 0)
    return 0;
  return Math.round((done / total) * 100);
}
