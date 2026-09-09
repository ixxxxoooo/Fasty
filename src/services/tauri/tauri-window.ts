// @author ixxxxoooo
// Tauri 桥接：窗口、快捷键与活动窗口

import type { ActiveWindowInfo, PluginShortcut } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { logger } from '@/utils/logger';

/** 隐藏窗口 */
export async function hideWindow(): Promise<void> {
  logger.debug('tauri', 'hideWindow');
  return invoke('hide_window');
}

/** 获取唤起 Launcher 的全局快捷键 */
export async function getLauncherShortcut(): Promise<string> {
  return invoke('get_launcher_shortcut');
}

/** 更新唤起 Launcher 的全局快捷键 */
export async function setLauncherShortcut(shortcut: string): Promise<string> {
  logger.info('tauri', `setLauncherShortcut: ${shortcut}`);
  return invoke('set_launcher_shortcut', { shortcut });
}

/** 获取全部自定义插件快捷键 */
export async function getPluginShortcuts(): Promise<PluginShortcut[]> {
  logger.debug('tauri', 'getPluginShortcuts');
  return invoke('get_plugin_shortcuts');
}

/** 更新指定插件命令的全局快捷键（空字符串清除） */
export async function setPluginShortcut(pluginId: string, commandName: string, shortcut: string): Promise<string> {
  logger.info('tauri', `setPluginShortcut: ${pluginId}:${commandName}=${shortcut}`);
  return invoke('set_plugin_shortcut', { pluginId, commandName, shortcut });
}

/** 获取当前活动窗口信息 */
export async function getActiveWindowInfo(): Promise<ActiveWindowInfo> {
  return invoke('get_active_window_info');
}

/** 获取选中文本（通过模拟 Cmd+C） */
export async function getSelectedText(): Promise<string> {
  return invoke('get_selected_text');
}
