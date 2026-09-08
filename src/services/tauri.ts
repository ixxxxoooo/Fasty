import type {
  ActiveWindowInfo,
  ClipboardEntry,
  ContentMatchResult,
  FileResult,
  PluginInfo,
  PluginShortcut,
  SearchItem,
  SettingItem,
  ToolResult,
} from '@/types';
// @author ixxxxoooo
import { invoke } from '@tauri-apps/api/core';
import { logger } from '@/utils/logger';

// ─────── 扩展匹配 API（P0: files/img/window + 超级面板） ───────

/** 搜索工具与命令 */
export async function searchItems(query: string): Promise<SearchItem[]> {
  logger.debug('tauri', `searchItems: query="${query}"`);
  const result = await invoke<SearchItem[]>('search', { query });
  logger.debug('tauri', `searchItems: ${result.length} 条结果`);
  return result;
}

/** 搜索本地文件 */
export async function searchFiles(query: string): Promise<FileResult[]> {
  logger.debug('tauri', `searchFiles: query="${query}"`);
  const result = await invoke<FileResult[]>('search_files', { query });
  logger.debug('tauri', `searchFiles: ${result.length} 条结果`);
  return result;
}

/** 打开 macOS 应用 */
export async function openApp(path: string): Promise<void> {
  logger.info('tauri', `openApp: ${path}`);
  return invoke('open_app', { path });
}

/** 获取应用图标 base64 PNG */
export async function getAppIcon(path: string): Promise<string | null> {
  logger.debug('tauri', `getAppIcon: ${path}`);
  return invoke<string | null>('get_app_icon', { path });
}

/** 刷新应用列表 */
export async function refreshApps(): Promise<void> {
  logger.info('tauri', 'refreshApps');
  return invoke('refresh_apps');
}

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

/** 获取剪贴板历史（支持按类型筛选） */
export async function getClipboardHistory(limit?: number, contentType?: string): Promise<ClipboardEntry[]> {
  return invoke('get_clipboard_history', { limit: limit ?? 100, contentType });
}

/** 获取收藏的剪贴板条目 */
export async function getClipboardFavorites(limit?: number): Promise<ClipboardEntry[]> {
  return invoke('get_clipboard_favorites', { limit: limit ?? 100 });
}

/** 搜索剪贴板历史 */
export async function searchClipboard(query: string, limit?: number): Promise<ClipboardEntry[]> {
  return invoke('search_clipboard', { query, limit: limit ?? 50 });
}

/** 添加剪贴板条目 */
export async function addClipboardEntry(content: string, contentType?: string): Promise<void> {
  return invoke('add_clipboard_entry', { content, contentType: contentType ?? 'text' });
}

/** 删除剪贴板条目 */
export async function deleteClipboardEntry(id: number): Promise<void> {
  return invoke('delete_clipboard_entry', { id });
}

/** 清空剪贴板历史（保留置顶和收藏） */
export async function clearClipboardHistory(): Promise<void> {
  return invoke('clear_clipboard_history');
}

/** 切换剪贴板条目置顶状态 */
export async function toggleClipboardPin(id: number): Promise<void> {
  return invoke('toggle_clipboard_pin', { id });
}

/** 切换剪贴板条目收藏状态 */
export async function toggleClipboardFavorite(id: number): Promise<void> {
  return invoke('toggle_clipboard_favorite', { id });
}

/** 写入系统剪贴板（系统级 API） */
export async function writeToClipboard(content: string): Promise<void> {
  return invoke('write_to_clipboard', { content });
}

/**
 * 将本地图片文件写回系统剪贴板
 * @param path 图片绝对路径
 */
export async function writeImageFileToClipboard(path: string): Promise<void> {
  return invoke('write_image_file_to_clipboard', { path });
}

/** JSON 格式化 */
export async function formatJson(input: string, indent?: number): Promise<ToolResult> {
  return invoke('format_json', { input, indent: indent ?? 2 });
}

/** JSON 压缩 */
export async function minifyJson(input: string): Promise<ToolResult> {
  return invoke('minify_json', { input });
}

/** 数学表达式计算 */
export async function calculate(expression: string): Promise<ToolResult> {
  return invoke('calculate', { expression });
}

/** Base64 编码 */
export async function base64Encode(input: string): Promise<ToolResult> {
  return invoke('base64_encode', { input });
}

/** Base64 解码 */
export async function base64Decode(input: string): Promise<ToolResult> {
  return invoke('base64_decode', { input });
}

/** 计算 Hash 值 */
export async function computeHash(input: string, algorithm: string): Promise<ToolResult> {
  return invoke('compute_hash', { input, algorithm });
}

/** 翻译文本 */
export async function translateText(text: string, from: string, to: string): Promise<string> {
  return invoke('translate_text', { text, from, to });
}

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

/** 获取当前活动窗口信息 */
export async function getActiveWindowInfo(): Promise<ActiveWindowInfo> {
  return invoke('get_active_window_info');
}

/** 获取选中文本（通过模拟 Cmd+C） */
export async function getSelectedText(): Promise<string> {
  return invoke('get_selected_text');
}

// ─────── 超级面板增强 API ───────

/** 智能预览检测结果 */
export interface SmartPreview {
  type:
    | 'Timestamp'
    | 'Url'
    | 'Color'
    | 'IpAddress'
    | 'Json'
    | 'MathExpr'
    | 'Email'
    | 'FilePath'
    | 'FinderSelection'
    | 'Base64'
    | 'UrlEncoded'
    | 'Jwt'
    | 'CodeSnippet'
    | 'PhoneNumber'
    | 'UnitConversion'
    | 'Dictionary'
    | 'Translation'
    | 'PlainText'
  // Dictionary
  word?: string
  phonetic?: string
  definition?: string
  // Timestamp / Base64 / Phone / UrlEncoded / etc.
  original?: string
  formatted?: string
  relative?: string
  // Url
  url?: string
  domain?: string
  protocol?: string
  // Color
  value?: string
  hex?: string
  rgb?: string
  // IpAddress
  ip?: string
  version?: string
  // Json / CodeSnippet
  line_count?: number
  // MathExpr
  expr?: string
  result?: string
  // Email
  email?: string
  // Translation
  source?: string
  detected_lang?: string
  // PlainText / FinderSelection
  summary?: string
  char_count?: number
  word_count?: number
  // FilePath
  path?: string
  exists?: boolean
  is_dir?: boolean
  file_name?: string
  ext?: string
  file_size?: number
  // FinderSelection
  paths?: string[]
  count?: number
  // Base64 / UrlEncoded
  decoded?: string
  is_text?: boolean
  // Jwt
  token?: string
  header?: string
  payload?: string
  expired?: boolean
  // CodeSnippet
  language?: string
  // UnitConversion
  from_val?: number
  from_unit?: string
  conversions?: string[]
}

/** 智能预览检测 */
export async function smartPreviewDetect(text: string): Promise<SmartPreview[]> {
  return invoke('smart_preview_detect', { text });
}

/** 辅助功能权限诊断 */
export interface AccessibilityStatus {
  trusted: boolean
  executable_path: string
  is_app_bundle: boolean
  bundle_id: string | null
  hint: string
}

/** 检查辅助功能权限 */
export async function checkAccessibilityPermission(): Promise<boolean> {
  return invoke('check_accessibility_permission');
}

/** 获取辅助功能权限诊断详情 */
export async function getAccessibilityStatus(): Promise<AccessibilityStatus> {
  return invoke('get_accessibility_status');
}

/** 请求辅助功能权限 */
export async function requestAccessibilityPermission(): Promise<boolean> {
  return invoke('request_accessibility_permission');
}

/** 打开系统辅助功能设置页 */
export async function openAccessibilitySettings(): Promise<void> {
  return invoke('open_accessibility_settings');
}

/** 获取超级面板鼠标触发状态 */
export async function getSuperPanelMouseEnabled(): Promise<boolean> {
  return invoke('get_super_panel_mouse_enabled');
}

/** 设置超级面板鼠标触发开关 */
export async function setSuperPanelMouseEnabled(enabled: boolean): Promise<void> {
  return invoke('set_super_panel_mouse_enabled', { enabled });
}

/** 获取超级面板鼠标长按阈值（毫秒） */
export async function getSuperPanelMouseThreshold(): Promise<number> {
  return invoke('get_super_panel_mouse_threshold');
}

/** 设置超级面板鼠标长按阈值（毫秒） */
export async function setSuperPanelMouseThreshold(threshold: number): Promise<void> {
  return invoke('set_super_panel_mouse_threshold', { threshold });
}

/** 获取超级面板鼠标中键触发状态 */
export async function getSuperPanelMiddleClickEnabled(): Promise<boolean> {
  return invoke('get_super_panel_middle_click_enabled');
}

/** 设置超级面板鼠标中键触发开关 */
export async function setSuperPanelMiddleClickEnabled(enabled: boolean): Promise<void> {
  return invoke('set_super_panel_middle_click_enabled', { enabled });
}

/** 模拟 Cmd+V 粘贴替换选中文本 */
export async function pasteAndReplaceText(text: string): Promise<void> {
  return invoke('paste_and_replace_text', { text });
}

/** 让 Fasty 失焦并延时模拟 Cmd+V 粘贴到目标应用（默认 120ms） */
export async function simulatePaste(delayMs?: number): Promise<void> {
  return invoke('simulate_paste', { delay_ms: delayMs });
}

/** 获取 Finder 中选中的文件列表 */
export async function getFinderSelection(): Promise<string[]> {
  return invoke('get_finder_selection');
}

/** 主动调起超级面板 */
export async function triggerSuperPanel(): Promise<void> {
  return invoke('trigger_super_panel');
}

// ─────── 后台任务 API（P2） ───────

/** 注册后台任务 */
export async function registerBackgroundTask(
  pluginId: string,
  taskName: string,
  intervalMs: number,
  command: string,
): Promise<void> {
  return invoke('register_background_task', { pluginId, taskName, intervalMs, command });
}

/** 启动指定插件的后台任务 */
export async function startBackgroundTasks(pluginId: string): Promise<void> {
  return invoke('start_background_tasks', { pluginId });
}

/** 停止指定插件的后台任务 */
export async function stopBackgroundTasks(pluginId: string): Promise<void> {
  return invoke('stop_background_tasks', { pluginId });
}

/** 单词定义信息 */
export interface WordDefinition {
  word: string
  phonetic: string
  phonetic_en?: string
  phonetic_us?: string
  brief_cn?: string
  definition: string
  examples?: string[]
}

/** 快速查词（离线优先，纳秒级响应） */
export async function dictLookup(word: string): Promise<WordDefinition | null> {
  return invoke<WordDefinition | null>('dict_lookup', { word });
}

/** 单词多维模糊/中文反向搜索（离线优先，极高响应速度） */
export async function dictSearch(query: string, limit?: number): Promise<WordDefinition[]> {
  return invoke<WordDefinition[]>('dict_search', { query, limit });
}
