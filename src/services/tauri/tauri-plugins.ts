// @author ixxxxoooo
// Tauri 桥接：插件管理与内容匹配

import type { ContentMatchResult, PluginInfo, SearchItem } from '@/types';
import { invoke } from '@tauri-apps/api/core';
import { logger } from '@/utils/logger';

/** 获取插件列表 */
export async function getPlugins(): Promise<PluginInfo[]> {
  logger.debug('tauri', 'getPlugins');
  return invoke('get_plugins');
}

/** 获取启动器默认插件列表（后端已过滤：内置 + 已启用） */
export async function getDefaultPluginItems(): Promise<SearchItem[]> {
  logger.debug('tauri', 'getDefaultPluginItems');
  return invoke('get_default_plugin_items');
}

/** 获取最近使用记录（后端已过滤被禁用插件） */
export async function getRecentUsage(): Promise<SearchItem[]> {
  logger.debug('tauri', 'getRecentUsage');
  return invoke('get_recent_usage');
}

/** 启用插件 */
export async function enablePlugin(id: string): Promise<void> {
  logger.info('tauri', `enablePlugin: ${id}`);
  return invoke('enable_plugin', { id });
}

/** 禁用插件 */
export async function disablePlugin(id: string): Promise<void> {
  logger.info('tauri', `disablePlugin: ${id}`);
  return invoke('disable_plugin', { id });
}

/** 卸载插件 */
export async function uninstallPlugin(id: string): Promise<void> {
  logger.info('tauri', `uninstallPlugin: ${id}`);
  return invoke('uninstall_plugin', { id });
}

/** 重新安装插件 */
export async function reinstallPlugin(id: string): Promise<void> {
  logger.info('tauri', `reinstallPlugin: ${id}`);
  return invoke('reinstall_plugin', { id });
}

/** 选择插件目录 */
export async function pickPluginDirectory(): Promise<string | null> {
  return invoke<string | null>('pick_plugin_directory');
}

/** 安装第三方插件 */
export async function installThirdPartyPlugin(sourcePath: string): Promise<string> {
  logger.info('tauri', `installThirdPartyPlugin: ${sourcePath}`);
  return invoke('install_third_party_plugin', { sourcePath });
}

/** 获取第三方插件的资源基础路径 */
export async function getPluginBasePath(pluginId: string): Promise<string> {
  return invoke<string>('get_plugin_base_path', { pluginId });
}

/** 匹配粘贴内容对应的插件 */
export async function matchContent(text: string): Promise<string | null> {
  return invoke('match_content', { text });
}

/** 匹配所有符合条件的内容（返回全部匹配 — 用于超级面板） */
export async function matchContentAll(text: string): Promise<ContentMatchResult[]> {
  return invoke('match_content_all', { text });
}

/** 匹配文件列表（files 类型 — 拖入文件触发） */
export async function matchFiles(paths: string[]): Promise<ContentMatchResult[]> {
  return invoke('match_files', { paths });
}

/** 匹配图片（img 类型 — 剪贴板图片粘贴触发） */
export async function matchImage(): Promise<ContentMatchResult[]> {
  return invoke('match_image');
}

/** 匹配当前活动窗口 */
export async function matchActiveWindow(): Promise<ContentMatchResult[]> {
  return invoke('match_active_window');
}
