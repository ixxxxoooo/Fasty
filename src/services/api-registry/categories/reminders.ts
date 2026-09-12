// @author ixxxxoooo
/** 通用定时提醒 API — 插件注册，宿主到点通知 */

import type { ApiDefinition, SdkMethodMeta } from '../types';

export const remindersApi: Record<string, ApiDefinition> = {
  'reminders.schedule': {
    invoke: 'reminder_schedule',
    injectPluginId: true,
    mapArgs: (
      payload: { id: string, fireAt: number, title: string, body?: string } | string,
      fireAt?: number,
      title?: string,
      body?: string,
    ) => {
      // 支持对象形式或位置参数
      if (payload && typeof payload === 'object') {
        return {
          id: payload.id,
          fireAt: payload.fireAt,
          title: payload.title,
          body: payload.body ?? '',
        };
      }
      return {
        id: payload,
        fireAt: fireAt ?? 0,
        title: title ?? '',
        body: body ?? '',
      };
    },
  },
  'reminders.cancel': {
    invoke: 'reminder_cancel',
    injectPluginId: true,
    mapArgs: (id: string) => ({ id }),
  },
  'reminders.list': {
    invoke: 'reminder_list',
    injectPluginId: true,
    mapArgs: () => ({}),
  },
};

export const remindersSdkMethods: SdkMethodMeta[] = [
  { method: 'reminders.schedule', path: 'reminders.schedule', params: ['id', 'fireAt', 'title', 'body'] },
  { method: 'reminders.cancel', path: 'reminders.cancel', params: ['id'] },
  { method: 'reminders.list', path: 'reminders.list', params: [] },
];
