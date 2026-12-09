// @author ixxxxoooo
/**
 * 设置读写手写封装
 *
 * settings.set 除持久化外需广播 setting-changed，并在剪贴板开关变更时同步监控状态。
 */

import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { logger } from '@/utils/logger';
import { api } from './api-caller';
import { callerPluginId, requirePermission } from './permission';

const settingsGet = api('settings.get');

/**
 * 读取全局设置
 * @param key 设置键
 * @returns 设置值；不存在时为 null
 */
export async function getSetting(key: string): Promise<string | null> {
  return (await settingsGet(key)) as string | null;
}

/**
 * 写入全局设置并广播变更
 * @param key 设置键
 * @param value 设置值
 */
export async function setSetting(key: string, value: string): Promise<void> {
  const pluginId = callerPluginId();
  await requirePermission('settings.write', pluginId);
  await invoke('set_setting', { key, value, pluginId });
  try {
    await emit('setting-changed', { key, value });
  }
  catch (e: unknown) {
    logger.warn('fasty-settings', '广播 setting-changed 失败', e);
  }
  if (key === 'clipboard_enabled') {
    try {
      await invoke('set_clipboard_monitor', { enabled: value === 'true' });
    }
    catch (e: unknown) {
      logger.warn('fasty-settings', '同步剪贴板监控开关失败', e);
    }
  }
}
