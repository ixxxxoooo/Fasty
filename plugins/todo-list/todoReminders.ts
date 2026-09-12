// @author ixxxxoooo
// Todo 与系统提醒 API 对接 — 注册 / 取消 / 对账

import type { TodoItem } from './types';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { getRemindAt } from './todoUtils';

interface ReminderListItem {
  id: string
  fireAt: number
  title: string
  body: string
}

/**
 * 为待办注册或更新系统提醒
 * @param item 待办项
 * @param title 通知标题（i18n）
 */
export async function scheduleTodoReminder(item: TodoItem, title: string): Promise<void> {
  const fireAt = getRemindAt(item);
  if (item.done || fireAt == null) {
    await cancelTodoReminder(item.id);
    return;
  }
  try {
    await fasty.reminders.schedule({
      id: item.id,
      fireAt,
      title,
      body: item.text,
    });
  }
  catch (e: unknown) {
    logger.warn('todo-list', '注册系统提醒失败', e);
  }
}

/**
 * 取消待办对应的系统提醒
 * @param itemId 待办 ID
 */
export async function cancelTodoReminder(itemId: string): Promise<void> {
  try {
    await fasty.reminders.cancel(itemId);
  }
  catch (e: unknown) {
    logger.debug('todo-list', '取消系统提醒失败（可忽略）', e);
  }
}

/**
 * 打开插件时对账：
 * - 需要提醒的补 schedule
 * - 系统侧已不在 pending（多半已触发）则标 reminded
 * - 其余 cancel，避免脏注册
 * @param items 全部待办
 * @param title 通知标题
 * @returns 是否改动了 items（调用方据此 saveData）
 */
export async function reconcileTodoReminders(items: TodoItem[], title: string): Promise<boolean> {
  let pendingIds = new Set<string>();
  try {
    const pending = (await fasty.reminders.list()) as ReminderListItem[];
    pendingIds = new Set((pending ?? []).map(p => p.id));
  }
  catch (e: unknown) {
    logger.debug('todo-list', '拉取系统提醒列表失败，跳过 pending 对账', e);
  }

  let changed = false;
  const now = Date.now();

  for (const item of items) {
    const fireAt = getRemindAt(item);
    const needsReminder = !item.done && fireAt != null && !item.reminded;

    if (needsReminder) {
      // 已过期且不在 pending：系统已触发过，补标 reminded，避免反复 schedule
      if (fireAt <= now && !pendingIds.has(item.id)) {
        item.reminded = true;
        changed = true;
        continue;
      }
      await scheduleTodoReminder(item, title);
      continue;
    }

    if (pendingIds.has(item.id))
      await cancelTodoReminder(item.id);
    else if (fireAt != null || item.reminded)
      await cancelTodoReminder(item.id);
  }

  return changed;
}
