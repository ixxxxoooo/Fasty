// @author ixxxxoooo
/**
 * 插件生命周期与系统事件监听 API
 */

import type { UnlistenFn } from './fasty-input';
import type { ClipboardEntry, PluginEnterAction } from '@/types';

import { listen } from '@tauri-apps/api/event';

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
