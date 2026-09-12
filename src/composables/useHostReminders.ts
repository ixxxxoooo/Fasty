// @author ixxxxoooo
// 宿主级提醒点击兜底 — 仅处理通知点击；不在 reminder-fired 时整包写回 plugin_data

import type { UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { onMounted, onUnmounted } from 'vue';
import { logger } from '@/utils/logger';

interface TodoPluginData {
  items?: Array<{
    id: string
    done?: boolean
    reminded?: boolean
    text?: string
    [key: string]: unknown
  }>
  [key: string]: unknown
}

/**
 * 将 Todo 指定项标为完成：始终基于最新 DB 快照修改单条，避免覆盖新待办
 */
async function markTodoDoneInDb(itemId: string): Promise<void> {
  const raw = await invoke<string | null>('db_get', {
    pluginId: 'todo-list',
    key: 'data',
  });
  if (!raw)
    return;

  let data: TodoPluginData;
  try {
    data = JSON.parse(raw) as TodoPluginData;
  }
  catch (e: unknown) {
    logger.warn('hostReminders', '解析 todo-list 数据失败', e);
    return;
  }

  if (!Array.isArray(data.items))
    return;

  const item = data.items.find(i => i.id === itemId);
  if (!item || item.done)
    return;

  item.done = true;
  item.reminded = true;

  await invoke('db_put', {
    pluginId: 'todo-list',
    key: 'data',
    value: JSON.stringify(data),
  });

  try {
    await invoke('reminder_cancel', { pluginId: 'todo-list', id: itemId });
  }
  catch (e: unknown) {
    logger.debug('hostReminders', '取消提醒失败（可忽略）', e);
  }
}

/**
 * 宿主启动时注册通知点击兜底（插件未打开时把对应 Todo 标完成）
 */
export function useHostReminders(): void {
  let unClick: UnlistenFn | null = null;

  onMounted(async () => {
    try {
      unClick = await listen<{ notificationId?: string, id?: string, pluginId?: string }>(
        'notification-click',
        (event) => {
          const pluginId = event.payload.pluginId;
          if (pluginId && pluginId !== 'todo-list')
            return;
          const nid = event.payload.notificationId ?? event.payload.id;
          if (!nid)
            return;
          if (pluginId === 'todo-list' || nid.startsWith('todo-')) {
            void markTodoDoneInDb(nid).catch((e: unknown) => logger.debug('hostReminders', '通知点击写回失败', e));
          }
        },
      );
    }
    catch (e: unknown) {
      logger.debug('hostReminders', '注册 notification-click 失败', e);
    }
  });

  onUnmounted(() => {
    unClick?.();
  });
}
