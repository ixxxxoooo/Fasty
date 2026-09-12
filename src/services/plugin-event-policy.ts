// @author ixxxxoooo
// 桥接事件默认拒绝：全局广播不能绕过插件的权限和归属隔离。
import { invoke } from '@tauri-apps/api/core';

const OWNED_EVENTS = new Set([
  'sub-input-change',
  'plugin-enter',
  'plugin-out',
  'plugin-detach',
  'plugin-redirect',
  'background-task-tick',
  'plugin-shortcut-triggered',
  'notification-click',
  'reminder-fired',
]);
const STREAM_EVENTS = new Set([
  'ws-message',
  'sse-event',
  'stream-command',
  'download-progress',
  'speed-test-progress',
]);

const GLOBAL_BROADCAST_EVENTS = new Set(['fasty:window-shown', 'setting-changed', 'screenshot-history-updated']);

export async function canForwardPluginEvent(pluginId: string, event: string, payload: unknown): Promise<boolean> {
  if (event === 'theme-changed' || GLOBAL_BROADCAST_EVENTS.has(event))
    return true;
  if (event === 'clipboard-change')
    return invoke<boolean>('check_plugin_permission', { pluginId, permission: 'clipboard.read' });
  const owner = payload && typeof payload === 'object' && 'pluginId' in payload ? payload.pluginId : undefined;
  if (OWNED_EVENTS.has(event) || STREAM_EVENTS.has(event))
    return owner === pluginId;
  return false;
}
