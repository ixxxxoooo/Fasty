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

const GLOBAL_BROADCAST_EVENTS = new Set(['fasty:window-shown', 'screenshot-history-updated']);

/** 敏感设置键后缀（与 Rust settings_service::is_sensitive_key 保持一致） */
const SENSITIVE_SETTING_SUFFIXES = ['_api_key', '_secret', '_password', '_token'];

/** 判断设置键是否敏感，敏感键变更不得推送给插件 */
export function isSensitiveSettingKey(key: unknown): boolean {
  if (typeof key !== 'string')
    return true;
  const lower = key.toLowerCase();
  return lower === 'api_key' || SENSITIVE_SETTING_SUFFIXES.some(suffix => lower.endsWith(suffix));
}

/** setting-changed 仅转发给声明 settings.read 的插件，且过滤敏感键 */
async function canForwardSettingChanged(pluginId: string, payload: unknown): Promise<boolean> {
  const key = payload && typeof payload === 'object' && 'key' in payload ? payload.key : undefined;
  if (isSensitiveSettingKey(key))
    return false;
  return invoke<boolean>('check_plugin_permission', { pluginId, permission: 'settings.read' });
}

export async function canForwardPluginEvent(pluginId: string, event: string, payload: unknown): Promise<boolean> {
  if (event === 'theme-changed' || GLOBAL_BROADCAST_EVENTS.has(event))
    return true;
  if (event === 'setting-changed')
    return canForwardSettingChanged(pluginId, payload);
  if (event === 'clipboard-change')
    return invoke<boolean>('check_plugin_permission', { pluginId, permission: 'clipboard.read' });
  const owner = payload && typeof payload === 'object' && 'pluginId' in payload ? payload.pluginId : undefined;
  if (OWNED_EVENTS.has(event) || STREAM_EVENTS.has(event))
    return owner === pluginId;
  return false;
}
