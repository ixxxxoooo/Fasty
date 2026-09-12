// @author ixxxxoooo
// ToDo 提醒生命周期 — 对账系统 reminders、监听触发与通知点击（无本地轮询）

import type { Ref } from 'vue';
import type { TodoItem } from '../types';
import { onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { cancelTodoReminder, reconcileTodoReminders } from '../todoReminders';

interface UseTodoRemindersOptions {
  items: Ref<TodoItem[]>
  saveData: () => void
  loadData: () => void
  focusInput: () => void
}

export function useTodoReminders(options: UseTodoRemindersOptions) {
  const { items, saveData, loadData, focusInput } = options;
  const { t } = useI18n();

  const cleanups: (() => void)[] = [];

  /**
   * 宿主提醒已触发：标记 reminded，避免重复业务态
   */
  function onReminderFired(payload: { pluginId: string, id: string, fireAt: number }): void {
    if (payload.pluginId && payload.pluginId !== 'todo-list')
      return;
    const item = items.value.find(i => i.id === payload.id);
    if (!item)
      return;
    if (!item.reminded) {
      item.reminded = true;
      saveData();
    }
  }

  /**
   * 通知点击：标记完成并取消系统提醒
   */
  function onNotifyClick(payload: { notificationId: string, pluginId?: string }): void {
    if (payload.pluginId && payload.pluginId !== 'todo-list')
      return;
    const nid = payload.notificationId;
    if (!nid)
      return;
    const item = items.value.find(i => i.id === nid);
    if (item && !item.done) {
      item.done = true;
      item.reminded = true;
      saveData();
      void cancelTodoReminder(item.id);
    }
  }

  onMounted(() => {
    // 数据已在 useTodoData 同步 hydrate；此处再拉一次防止 PluginView 晚到写入
    loadData();
    focusInput();

    void (async () => {
      try {
        const changed = await reconcileTodoReminders(items.value, t('todoList.reminderTitle'));
        if (changed)
          saveData();
      }
      catch (e: unknown) {
        logger.debug('todo-list', '提醒对账失败', e);
      }
    })();

    void (async () => {
      try {
        const unFired = await fasty.onReminderFired(onReminderFired);
        cleanups.push(unFired);
      }
      catch (e: unknown) {
        logger.debug('todo-list', '注册 reminder-fired 监听失败', e);
      }

      try {
        const unClick = await fasty.onNotificationClick(onNotifyClick);
        cleanups.push(unClick);
      }
      catch (e: unknown) {
        logger.debug('todo-list', '注册通知点击监听失败', e);
      }
    })();
  });

  onUnmounted(() => {
    cleanups.forEach(fn => fn());
  });
}
