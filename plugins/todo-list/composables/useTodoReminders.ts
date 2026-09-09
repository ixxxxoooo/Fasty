// @author ixxxxoooo
// ToDo 到期提醒 — 定时轮询与通知点击回调

import type { Ref } from 'vue';
import type { TodoItem } from '../types';
import { listen } from '@tauri-apps/api/event';
import { onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { REMINDER_CHECK_INTERVAL_MS } from '../constants';

interface UseTodoRemindersOptions {
  items: Ref<TodoItem[]>
  saveData: () => void
  loadData: () => void
  focusInput: () => void
}

export function useTodoReminders(options: UseTodoRemindersOptions) {
  const { items, saveData, loadData, focusInput } = options;
  const { t } = useI18n();

  /** 提醒检查定时器 */
  let reminderTimer: ReturnType<typeof setInterval> | null = null;
  /** 通知点击监听取消函数 */
  let notifyUnlisten: (() => void) | null = null;

  /**
   * 检查到期项并发送系统通知
   * 仅在到期时刻到达且未提醒时触发一次
   */
  async function checkReminders(): Promise<void> {
    const now = Date.now();
    for (const item of items.value) {
      if (item.done || !item.dueAt || item.reminded)
        continue;
      if (now >= item.dueAt) {
        try {
          await fasty.showNotificationWithId(t('todoList.reminderTitle'), item.text, `todo-${item.id}`);
          item.reminded = true;
          saveData();
        }
        catch (e: unknown) {
          logger.debug('todo-list', '发送到期提醒通知失败', e);
        }
      }
    }
  }

  onMounted(async () => {
    loadData();
    focusInput();

    // 每 15 秒检查一次到期项
    reminderTimer = setInterval(checkReminders, REMINDER_CHECK_INTERVAL_MS);
    void checkReminders();

    // 监听通知点击事件 — 标记对应待办为已完成
    notifyUnlisten = await listen<{ notificationId: string }>('notification-click', (event) => {
      const nid = event.payload.notificationId;
      if (nid.startsWith('todo-')) {
        const todoId = nid.replace('todo-', '');
        const item = items.value.find(i => i.id === todoId);
        if (item && !item.done) {
          item.done = true;
          item.reminded = true;
          saveData();
        }
      }
    });
  });

  onUnmounted(() => {
    if (reminderTimer)
      clearInterval(reminderTimer);
    if (notifyUnlisten)
      notifyUnlisten();
  });
}
