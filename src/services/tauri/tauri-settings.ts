// @author ixxxxoooo
// Tauri 桥接：应用设置

import type { SettingItem } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { logger } from '@/utils/logger';

/** 保存设置项 */
export async function setSetting(key: string, value: string): Promise<void> {
  logger.debug('tauri', `setSetting: ${key}=${value}`);
  return invoke('set_setting', { key, value });
}

/** 获取所有设置项 */
export async function getAllSettings(): Promise<SettingItem[]> {
  logger.debug('tauri', 'getAllSettings');
  return invoke('get_all_settings');
}
