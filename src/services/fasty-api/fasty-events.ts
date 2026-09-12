// @author ixxxxoooo
/**
 * 插件生命周期与系统事件监听 API
 */

import type { UnlistenFn } from './fasty-input';
import type { ClipboardEntry, PluginEnterAction } from '@/types';

import { emit, listen } from '@tauri-apps/api/event';

/**
 * 监听插件进入事件
 * @param callback 进入回调，接收完整的 PluginEnterAction
 * @returns 取消监听函数
 */
export async function onPluginEnter(callback: (action: PluginEnterAction) => void): Promise<UnlistenFn> {
  return listen<PluginEnterAction>('plugin-enter', (event) => {
    callback(event.payload);
  });
}

/** 监听插件退出事件 */
export async function onPluginOut(callback: (payload: { pluginId: string }) => void): Promise<UnlistenFn> {
  return listen<{ pluginId: string }>('plugin-out', (event) => {
    callback(event.payload);
  });
}

/** 监听插件分离事件 */
export async function onPluginDetach(
  callback: (payload: { pluginId: string, windowLabel: string }) => void,
): Promise<UnlistenFn> {
  return listen<{ pluginId: string, windowLabel: string }>('plugin-detach', (event) => {
    callback(event.payload);
  });
}

/** 监听主题变化事件 */
export async function onThemeChanged(callback: (theme: 'dark' | 'light') => void): Promise<UnlistenFn> {
  return listen<'dark' | 'light'>('theme-changed', (event) => {
    callback(event.payload);
  });
}

/** 监听剪贴板变化事件 */
export async function onClipboardChange(callback: (entry: ClipboardEntry) => void): Promise<UnlistenFn> {
  return listen<ClipboardEntry>('clipboard-change', (event) => {
    callback(event.payload);
  });
}

/** 监听插件间跳转事件 */
export async function onPluginRedirect(
  callback: (payload: { pluginId: string, payload?: unknown }) => void,
): Promise<UnlistenFn> {
  return listen<{ pluginId: string, payload?: unknown }>('plugin-redirect', (event) => {
    callback(event.payload);
  });
}

/** 监听系统通知点击事件 */
export async function onNotificationClick(
  callback: (payload: { notificationId: string, pluginId?: string, action?: string }) => void,
): Promise<UnlistenFn> {
  return listen<{ notificationId: string, pluginId?: string, action?: string }>('notification-click', (event) => {
    const raw = event.payload as { notificationId?: string, id?: string, pluginId?: string, action?: string };
    callback({
      notificationId: raw.notificationId ?? raw.id ?? '',
      pluginId: raw.pluginId,
      action: raw.action,
    });
  });
}

/** 监听系统定时提醒触发事件 */
export async function onReminderFired(
  callback: (payload: { pluginId: string, id: string, fireAt: number }) => void,
): Promise<UnlistenFn> {
  return listen<{ pluginId: string, id: string, fireAt: number }>('reminder-fired', (event) => {
    callback(event.payload);
  });
}

/** 监听网络测速进度事件 */
export async function onSpeedTestProgress(callback: (payload: unknown) => void): Promise<UnlistenFn> {
  return listen('speed-test-progress', (event) => {
    callback(event.payload);
  });
}

/** 监听主窗口再次显示（唤醒）事件 */
export async function onWindowShown(callback: () => void): Promise<UnlistenFn> {
  return listen('fasty:window-shown', () => {
    callback();
  });
}

/** 监听全局设置变更 */
export async function onSettingChanged(
  callback: (payload: { key: string, value: string }) => void,
): Promise<UnlistenFn> {
  return listen<{ key: string, value: string }>('setting-changed', (event) => {
    callback(event.payload);
  });
}

/** 监听截图历史列表更新 */
export async function onScreenshotHistoryUpdated(callback: () => void): Promise<UnlistenFn> {
  return listen('screenshot-history-updated', () => {
    callback();
  });
}

/**
 * 通用 Tauri 事件订阅（内置插件用，不限制事件白名单）
 * @param event 事件名
 * @param callback 回调
 */
export async function onFastyEvent<T>(event: string, callback: (payload: T) => void): Promise<UnlistenFn> {
  return listen<T>(event, (e) => {
    callback(e.payload);
  });
}

/**
 * 向前端广播 Tauri 事件（业务插件可通过桥接触发）
 * @param event 事件名
 * @param payload 载荷
 */
export async function emitFastyEvent(event: string, payload?: unknown): Promise<void> {
  await emit(event, payload);
}
