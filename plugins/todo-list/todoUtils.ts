// @author ixxxxoooo
// ToDo 待办纯函数工具 — 排序、到期判断与时间格式化

import type { TodoItem } from './types';

/** 到期 / 逾期状态 */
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

  // 已逾期
  if (diff < 0) {
    if (abs < minute)
      return t('todoList.overdue');
    if (abs < hour)
      return `${t('todoList.overdue')} ${Math.max(1, Math.floor(abs / minute))}${t('todoList.minuteShort')}`;
    if (abs < day)
      return `${t('todoList.overdue')} ${Math.max(1, Math.floor(abs / hour))}${t('todoList.hourShort')}`;
    return `${t('todoList.overdue')} ${Math.max(1, Math.floor(abs / day))}${t('todoList.dayShort')}`;
  }

  // 未来
  if (abs < minute)
    return t('todoList.justNow');
  if (abs < hour)
    return `${Math.max(1, Math.floor(abs / minute))}${t('todoList.minuteShort')}`;
  if (abs < day) {
    if (isDueToday(item))
      return t('todoList.dueToday');
    return `${Math.max(1, Math.floor(abs / hour))}${t('todoList.hourShort')}`;
  }

  // 超过一天显示绝对日期
  const d = new Date(item.dueAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
