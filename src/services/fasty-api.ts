// @author ygw
//! 统一插件 API 封装 — 类似 uTools 的 fasty 全局对象
//! 所有插件通过 fasty 对象调用系统能力
//!
//! 权限系统：
//! - 敏感 API 在调用前会检查当前插件是否声明了所需权限
//! - 权限在 manifest.json 的 permissions 数组中声明
//! - 未声明权限时抛出 PermissionDeniedError

import { invoke } from '@tauri-apps/api/core';
import { listen, emit } from '@tauri-apps/api/event';
import type {
  PlatformInfo,
  WindowTypeInfo,
  OpenDialogOptions,
  SaveDialogOptions,
  DisplayInfo,
  CursorPosition,
  FileMetadataInfo,
  DirEntry,
  PluginDataItem,
  HttpRequestOptions,
  HttpResponse,
  CommandResult,
  ClipboardEntry,
  ColorPickResult,
  PluginEnterAction,
  MainPushResult,
  SubInputChangeDetail,
} from '@/types';
import { logger } from '@/utils/logger';

// ─────────────────────── 权限系统 ───────────────────────

/**
 * 权限拒绝错误 — 当插件调用未声明权限的 API 时抛出
 */
export class PermissionDeniedError extends Error {
  public readonly pluginId: string;
  public readonly permission: string;

  constructor(pluginId: string, permission: string) {
    super(`插件 "${pluginId}" 未声明权限 "${permission}"，请在 manifest.json 的 permissions 中添加`);
    this.name = 'PermissionDeniedError';
    this.pluginId = pluginId;
    this.permission = permission;
  }
}

/**
 * 当前活跃插件上下文
 * 由 PluginView 在插件进入/退出时设置
 */
let _currentPluginId: string | null = null;

/** 权限检查缓存：pluginId:permission → boolean，避免重复 IPC */
const _permissionCache = new Map<string, boolean>();

/**
 * 设置当前活跃插件 ID（由 PluginView 调用）
 * @param pluginId 插件 ID，null 表示无活跃插件
 */
export function setCurrentPluginId(pluginId: string | null): void {
  _currentPluginId = pluginId;
}

/**
 * 获取当前活跃插件 ID
 */
export function getCurrentPluginId(): string | null {
  return _currentPluginId;
}

/** 当前调用方插件 ID（传给 Rust 侧权限校验） */
function callerPluginId(): string | null {
  return _currentPluginId;
}


/**
 * 清除指定插件的权限缓存
 * @param pluginId 插件 ID，不传则清除全部
 */
export function clearPermissionCache(pluginId?: string): void {
  if (pluginId) {
    for (const key of _permissionCache.keys()) {
      if (key.startsWith(`${pluginId}:`)) _permissionCache.delete(key);
    }
  } else {
    _permissionCache.clear();
  }
}

/**
 * 检查当前插件是否拥有指定权限
 * @param permission 所需权限标识
 * @throws PermissionDeniedError 权限不足时抛出
 */
async function requirePermission(permission: string): Promise<void> {
  if (!_currentPluginId) return; // 非插件上下文（Launcher/Settings）不限制

  const cacheKey = `${_currentPluginId}:${permission}`;
  if (_permissionCache.has(cacheKey)) {
    if (!_permissionCache.get(cacheKey)) {
      throw new PermissionDeniedError(_currentPluginId, permission);
    }
    return;
  }

  const allowed = await invoke<boolean>('check_plugin_permission', {
    pluginId: _currentPluginId,
    permission,
  });
  _permissionCache.set(cacheKey, allowed);

  if (!allowed) {
    logger.warn('fasty-api', `权限拒绝: 插件 ${_currentPluginId} 缺少 ${permission}`);
    throw new PermissionDeniedError(_currentPluginId, permission);
  }
}

// ─────────────────────── Shell / 系统 API ───────────────────────

/**
 * 系统默认程序打开文件/文件夹
 * @requires shell.execute
 */
async function shellOpenPath(path: string): Promise<void> {
  await requirePermission('shell.execute');
  logger.info('fasty-api', `shellOpenPath: ${path}`);
  return invoke('shell_open_path', { path, pluginId: callerPluginId() });
}

/**
 * 在 Finder 中显示文件
 * @requires shell.execute
 */
async function shellShowInFolder(path: string): Promise<void> {
  await requirePermission('shell.execute');
  logger.info('fasty-api', `shellShowInFolder: ${path}`);
  return invoke('shell_show_in_folder', { path, pluginId: callerPluginId() });
}

/**
 * 用默认浏览器打开 URL
 * @requires shell.execute
 */
async function shellOpenUrl(url: string): Promise<void> {
  await requirePermission('shell.execute');
  logger.info('fasty-api', `shellOpenUrl: ${url}`);
  return invoke('shell_open_url', { url, pluginId: callerPluginId() });
}

/**
 * 删除文件到废纸篓
 * @requires shell.execute
 */
async function shellTrashItem(path: string): Promise<void> {
  await requirePermission('shell.execute');
  logger.info('fasty-api', `shellTrashItem: ${path}`);
  return invoke('shell_trash_item', { path, pluginId: callerPluginId() });
}

/** 播放系统提示音 */
async function shellBeep(): Promise<void> {
  return invoke('shell_beep');
}

/** 弹出系统通知 */
async function showNotification(title: string, body: string): Promise<void> {
  logger.info('fasty-api', `showNotification: ${title}`);
  return invoke('show_notification', { title, body });
}

/**
 * 获取特殊目录路径
 * @param name 目录名称：home / desktop / downloads / documents / temp / pictures / music / videos / app_data / cache / config
 */
async function getPath(name: string): Promise<string> {
  return invoke<string>('get_path', { name });
}

/** 获取文件/扩展名的系统图标（base64 PNG） */
async function getFileIcon(path: string): Promise<string | null> {
  return invoke<string | null>('get_file_icon', { path });
}

/** 获取系统平台信息 */
async function getPlatform(): Promise<PlatformInfo> {
  return invoke<PlatformInfo>('get_platform');
}

/** 获取 Fasty 应用版本 */
async function getAppVersion(): Promise<string> {
  return invoke<string>('get_app_version');
}

/** 读取当前 Finder 窗口路径（macOS 专用） */
async function readCurrentFolderPath(): Promise<string> {
  return invoke<string>('read_current_folder_path');
}

/** 读取当前浏览器窗口 URL（支持 Safari/Chrome/Edge） */
async function readCurrentBrowserUrl(): Promise<string> {
  return invoke<string>('read_current_browser_url');
}

// ─────────────────────── 窗口 API ───────────────────────

/** 显示主窗口 */
async function showMainWindow(): Promise<void> {
  return invoke('show_main_window');
}

/** 隐藏主窗口 */
async function hideMainWindow(): Promise<void> {
  return invoke('hide_window');
}

/** 设置当前窗口大小（逻辑像素） */
async function setWindowSize(width: number, height: number): Promise<void> {
  return invoke('set_window_size', { width, height });
}

/** 设置窗口置顶 */
async function setWindowAlwaysOnTop(flag: boolean): Promise<void> {
  return invoke('set_window_always_on_top', { flag });
}

/** 获取当前窗口类型 */
async function getWindowType(): Promise<WindowTypeInfo> {
  return invoke<WindowTypeInfo>('get_window_type');
}

/** 弹出文件选择对话框 */
async function showOpenDialog(options: OpenDialogOptions = {}): Promise<string[]> {
  return invoke<string[]>('show_open_dialog', { options });
}

/** 弹出文件保存对话框 */
async function showSaveDialog(options: SaveDialogOptions = {}): Promise<string | null> {
  return invoke<string | null>('show_save_dialog', { options });
}

/** 获取当前是否深色主题 */
async function isDarkMode(): Promise<boolean> {
  return invoke<boolean>('is_dark_mode');
}

/**
 * 设置插件在主窗口中的高度（类似 uTools setExpendHeight）
 * @param height 窗口高度（像素）
 */
async function setExpendHeight(height: number): Promise<void> {
  return invoke('set_expend_height', { height });
}

// ─────────────────────── 输入 API ───────────────────────

/**
 * 复制文本到剪贴板并模拟粘贴到外部应用
 * @requires clipboard.write
 */
async function pasteText(text: string): Promise<void> {
  await requirePermission('clipboard.write');
  logger.info('fasty-api', 'pasteText');
  return invoke('paste_text', { text });
}

/**
 * 复制文件到剪贴板并模拟粘贴
 * @requires clipboard.write
 */
async function pasteFile(path: string): Promise<void> {
  await requirePermission('clipboard.write');
  logger.info('fasty-api', `pasteFile: ${path}`);
  return invoke('paste_file', { path });
}

/** 模拟键盘输入文本（逐字符） */
async function typeString(text: string): Promise<void> {
  logger.info('fasty-api', 'typeString');
  return invoke('type_string', { text });
}

// ─────────────────────── 数据存储 API ───────────────────────

const db = {
  /** 存储键值对（插件隔离） */
  async put(pluginId: string, key: string, value: string): Promise<void> {
    return invoke('db_put', { pluginId, key, value });
  },

  /** 读取键值对 */
  async get(pluginId: string, key: string): Promise<string | null> {
    return invoke<string | null>('db_get', { pluginId, key });
  },

  /** 删除键值对 */
  async remove(pluginId: string, key: string): Promise<void> {
    return invoke('db_remove', { pluginId, key });
  },

  /** 列出插件的所有键（支持前缀筛选） */
  async list(pluginId: string, prefix?: string): Promise<PluginDataItem[]> {
    return invoke<PluginDataItem[]>('db_list', { pluginId, prefix });
  },

  /** 清空插件所有数据 */
  async clear(pluginId: string): Promise<void> {
    return invoke('db_clear', { pluginId });
  },
};

// ─────────────────────── 剪贴板 API ───────────────────────

const clipboard = {
  /**
   * 获取剪贴板历史
   * @requires clipboard.read
   */
  async getHistory(limit?: number, contentType?: string): Promise<ClipboardEntry[]> {
    await requirePermission('clipboard.read');
    return invoke('get_clipboard_history', { limit: limit ?? 100, contentType });
  },

  /**
   * 获取收藏的剪贴板条目
   * @requires clipboard.read
   */
  async getFavorites(limit?: number): Promise<ClipboardEntry[]> {
    await requirePermission('clipboard.read');
    return invoke('get_clipboard_favorites', { limit: limit ?? 100 });
  },

  /**
   * 搜索剪贴板历史
   * @requires clipboard.read
   */
  async search(query: string, limit?: number): Promise<ClipboardEntry[]> {
    await requirePermission('clipboard.read');
    return invoke('search_clipboard', { query, limit: limit ?? 50 });
  },

  /**
   * 写入系统剪贴板
   * @requires clipboard.write
   */
  async write(content: string): Promise<void> {
    await requirePermission('clipboard.write');
    return invoke('write_to_clipboard', { content });
  },

  /**
   * 添加条目
   * @requires clipboard.write
   */
  async add(content: string, contentType?: string): Promise<void> {
    await requirePermission('clipboard.write');
    return invoke('add_clipboard_entry', { content, contentType: contentType ?? 'text' });
  },

  /**
   * 删除条目
   * @requires clipboard.write
   */
  async remove(id: number): Promise<void> {
    await requirePermission('clipboard.write');
    return invoke('delete_clipboard_entry', { id });
  },

  /**
   * 清空历史（保留置顶和收藏）
   * @requires clipboard.write
   */
  async clear(): Promise<void> {
    await requirePermission('clipboard.write');
    return invoke('clear_clipboard_history');
  },

  /**
   * 切换置顶
   * @requires clipboard.write
   */
  async togglePin(id: number): Promise<void> {
    await requirePermission('clipboard.write');
    return invoke('toggle_clipboard_pin', { id });
  },

  /**
   * 切换收藏
   * @requires clipboard.write
   */
  async toggleFavorite(id: number): Promise<void> {
    await requirePermission('clipboard.write');
    return invoke('toggle_clipboard_favorite', { id });
  },
};

// ─────────────────────── 屏幕 API ───────────────────────

/**
 * 获取主显示器信息
 * @requires screen
 */
async function getPrimaryDisplay(): Promise<DisplayInfo> {
  await requirePermission('screen');
  return invoke<DisplayInfo>('get_primary_display');
}

/**
 * 获取所有显示器信息
 * @requires screen
 */
async function getAllDisplays(): Promise<DisplayInfo[]> {
  await requirePermission('screen');
  return invoke<DisplayInfo[]>('get_all_displays');
}

/** 获取鼠标当前位置 */
async function getCursorPosition(): Promise<CursorPosition> {
  return invoke<CursorPosition>('get_cursor_position');
}

/**
 * 屏幕截图（交互式框选）
 * @requires screen
 */
async function screenCapture(savePath?: string): Promise<string> {
  await requirePermission('screen');
  return invoke<string>('screen_capture', { savePath });
}

/**
 * 屏幕取色器（弹出系统取色面板，用户选色后返回）
 * @requires screen
 * @returns 取色结果（hex、rgb 及分量）
 */
async function screenColorPick(): Promise<ColorPickResult> {
  await requirePermission('screen');
  return invoke<ColorPickResult>('screen_color_pick');
}

// ─────────────────────── 文件系统 API ───────────────────────

const fs = {
  /**
   * 读取文件内容
   * @requires fs.read
   */
  async readFile(path: string): Promise<string> {
    await requirePermission('fs.read');
    return invoke<string>('read_file', { path, pluginId: callerPluginId() });
  },

  /**
   * 写入文件
   * @requires fs.write
   */
  async writeFile(path: string, content: string): Promise<void> {
    await requirePermission('fs.write');
    return invoke('write_file', { path, content, pluginId: callerPluginId() });
  },

  /**
   * 读取目录列表
   * @requires fs.read
   */
  async readDir(path: string): Promise<DirEntry[]> {
    await requirePermission('fs.read');
    return invoke<DirEntry[]>('read_dir', { path, pluginId: callerPluginId() });
  },

  /**
   * 检查文件是否存在
   * @requires fs.read
   */
  async fileExists(path: string): Promise<boolean> {
    await requirePermission('fs.read');
    return invoke<boolean>('file_exists', { path, pluginId: callerPluginId() });
  },

  /**
   * 获取文件元数据
   * @requires fs.read
   */
  async fileMetadata(path: string): Promise<FileMetadataInfo> {
    await requirePermission('fs.read');
    return invoke<FileMetadataInfo>('file_metadata', { path, pluginId: callerPluginId() });
  },
};

// ─────────────────────── 拖拽 API ───────────────────────

/**
 * 从插件拖拽文件到其他窗口
 * @requires filesystem
 * @param paths 文件路径（单个或数组）
 */
async function startDrag(paths: string | string[]): Promise<void> {
  await requirePermission('filesystem');
  const pathArr = Array.isArray(paths) ? paths : [paths];
  return invoke('start_drag', { paths: pathArr });
}

// ─────────────────────── 插件间通信 / 动态指令 API ───────────────────────

/**
 * 跳转到另一个插件（增强版）
 * @param target 目标插件 ID 或 [插件名称, 指令名称] 数组
 * @param payload 传递的数据
 */
async function redirect(
  target: string | [string, string],
  payload?: unknown,
): Promise<void> {
  if (Array.isArray(target)) {
    logger.info('fasty-api', `redirect by label: ${target[0]}/${target[1]}`);
    await emit('plugin-redirect', { pluginName: target[0], cmdLabel: target[1], payload });
  } else {
    logger.info('fasty-api', `redirect: ${target}`);
    await emit('plugin-redirect', { pluginId: target, payload });
  }
}

/**
 * 动态注册搜索指令（运行时添加新的搜索项）
 * @param feature 搜索特征，包含 code、explain、cmds
 */
async function setFeature(feature: {
  code: string;
  explain: string;
  cmds: Array<{ type: string; label: string; }>;
}): Promise<void> {
  logger.info('fasty-api', `setFeature: ${feature.code}`);
  await emit('feature-register', feature);
}

/**
 * 动态移除搜索指令
 * @param code 特征代码
 */
async function removeFeature(code: string): Promise<void> {
  logger.info('fasty-api', `removeFeature: ${code}`);
  await emit('feature-unregister', { code });
}

// ─────────────────────── HTTP / 进程 API ───────────────────────

/**
 * 发送 HTTP 请求
 * @requires network
 */
async function httpRequest(options: HttpRequestOptions): Promise<HttpResponse> {
  await requirePermission('network');
  logger.info('fasty-api', `httpRequest: ${options.method ?? 'GET'} ${options.url}`);
  return invoke<HttpResponse>('http_request', { options, pluginId: callerPluginId() });
}

/**
 * 执行系统命令并返回结果
 * @requires shell.execute
 */
async function execCommand(cmd: string, args: string[] = []): Promise<CommandResult> {
  await requirePermission('shell.execute');
  logger.info('fasty-api', `execCommand: ${cmd} ${args.join(' ')}`);
  return invoke<CommandResult>('exec_command', { cmd, args, pluginId: callerPluginId() });
}

/**
 * 启动后台进程
 * @requires shell.execute
 */
async function spawnProcess(cmd: string, args: string[] = []): Promise<number> {
  await requirePermission('shell.execute');
  logger.info('fasty-api', `spawnProcess: ${cmd}`);
  return invoke<number>('spawn_process', { cmd, args, pluginId: callerPluginId() });
}

/**
 * 终止指定进程
 * @requires shell
 */
async function killProcess(pid: number): Promise<string> {
  await requirePermission('shell');
  logger.info('fasty-api', `killProcess: ${pid}`);
  return invoke<string>('kill_process', { pid, pluginId: callerPluginId() });
}

// ─────────────────────── 事件 API ───────────────────────

type UnlistenFn = () => void;

/**
 * 监听插件进入事件（增强版，带触发来源）
 * @param callback 进入回调，接收完整的 PluginEnterAction
 * @returns 取消监听函数
 */
async function onPluginEnter(
  callback: (action: PluginEnterAction) => void,
): Promise<UnlistenFn> {
  return listen<PluginEnterAction>('plugin-enter', (event) => {
    callback(event.payload);
  });
}

/** 监听插件退出事件 */
async function onPluginOut(callback: (payload: { pluginId: string }) => void): Promise<UnlistenFn> {
  return listen<{ pluginId: string }>('plugin-out', (event) => {
    callback(event.payload);
  });
}

/** 监听插件分离事件 */
async function onPluginDetach(callback: (payload: { pluginId: string; windowLabel: string }) => void): Promise<UnlistenFn> {
  return listen<{ pluginId: string; windowLabel: string }>('plugin-detach', (event) => {
    callback(event.payload);
  });
}

/** 监听主题变化事件 */
async function onThemeChanged(callback: (theme: 'dark' | 'light') => void): Promise<UnlistenFn> {
  return listen<'dark' | 'light'>('theme-changed', (event) => {
    callback(event.payload);
  });
}

/** 监听剪贴板变化事件 */
async function onClipboardChange(callback: (entry: ClipboardEntry) => void): Promise<UnlistenFn> {
  return listen<ClipboardEntry>('clipboard-change', (event) => {
    callback(event.payload);
  });
}

/** 监听插件间跳转事件 */
async function onPluginRedirect(callback: (payload: { pluginId: string; payload?: unknown }) => void): Promise<UnlistenFn> {
  return listen<{ pluginId: string; payload?: unknown }>('plugin-redirect', (event) => {
    callback(event.payload);
  });
}

// ─────────────────────── 子输入框 API ───────────────────────

/**
 * 设置子输入框 — 进入插件后，主搜索框变为子输入框
 * @param onChange 输入变化回调
 * @param placeholder 占位文本
 * @param isFocus 是否自动聚焦（默认 true）
 * @returns 取消监听函数
 */
async function setSubInput(
  onChange: (detail: SubInputChangeDetail) => void,
  placeholder?: string,
  isFocus?: boolean,
): Promise<UnlistenFn> {
  await emit('sub-input-set', { placeholder, isFocus: isFocus ?? true });
  return listen<SubInputChangeDetail>('sub-input-change', (event) => {
    onChange(event.payload);
  });
}

/**
 * 移除子输入框
 */
async function removeSubInput(): Promise<void> {
  await emit('sub-input-remove', {});
}

/**
 * 设置子输入框的值
 * @param text 输入框文本
 */
async function setSubInputValue(text: string): Promise<void> {
  await emit('sub-input-set-value', { text });
}

/** 聚焦子输入框 */
async function subInputFocus(): Promise<void> {
  await emit('sub-input-focus', {});
}

/** 子输入框失焦 */
async function subInputBlur(): Promise<void> {
  await emit('sub-input-blur', {});
}

/** 聚焦并选中子输入框内容 */
async function subInputSelect(): Promise<void> {
  await emit('sub-input-select', {});
}

// ─────────────────────── 搜索框推送 API ───────────────────────

/**
 * 注册搜索框推送回调 — 当用户在搜索框输入时，插件可以推送候选结果
 * 使用场景：剪贴板历史在搜索时推送匹配条目、翻译插件推送翻译结果
 * @param callback 接收搜索文本，返回推送结果数组
 * @param onSelect 用户选中推送项时的回调
 * @returns 取消监听函数
 */
async function onMainPush(
  callback: (action: { code: string; type: string; payload: string }) => MainPushResult[],
  onSelect: (action: PluginEnterAction) => boolean | void,
): Promise<UnlistenFn> {
  const unlisten = await listen<{ code: string; type: string; payload: string }>(
    'main-push-request',
    (event) => {
      const results = callback(event.payload);
      void emit('main-push-response', { results });
    },
  );

  const unlisten2 = await listen<PluginEnterAction>('main-push-select', (event) => {
    const shouldEnter = onSelect(event.payload);
    void emit('main-push-select-result', { enter: shouldEnter === true });
  });

  return () => {
    unlisten();
    unlisten2();
  };
}

// ─────────────────────── AI 工具注册 API ───────────────────────

/**
 * 注册 AI 工具 — 让 AI Agent 可以调用插件能力
 * @param toolName 工具名称（snake_case）
 * @param handler 工具处理函数
 */
async function registerTool(
  toolName: string,
  handler: (input: Record<string, unknown>) => Promise<unknown>,
): Promise<void> {
  await emit('ai-tool-register', { name: toolName });
  await listen<{ input: Record<string, unknown>; requestId: string }>(
    `ai-tool-call-${toolName}`,
    async (event) => {
      try {
        const result = await handler(event.payload.input);
        await emit(`ai-tool-result-${event.payload.requestId}`, { success: true, data: result });
      } catch (e) {
        await emit(`ai-tool-result-${event.payload.requestId}`, { success: false, error: String(e) });
      }
    },
  );
}

// ─────────────────────── 导出统一对象 ───────────────────────

/**
 * Fasty 统一插件 API 对象
 *
 * 类似 uTools 的 `utools` 全局对象，所有插件通过此对象
 * 调用系统级能力。
 *
 * @example
 * ```typescript
 * import { fasty } from '@/services/fasty-api';
 *
 * // 打开文件
 * await fasty.shellOpenPath('/path/to/file');
 *
 * // 读取插件数据
 * const data = await fasty.db.get('my-plugin', 'config');
 *
 * // 发送 HTTP 请求
 * const resp = await fasty.httpRequest({ url: 'https://api.example.com' });
 *
 * // 监听主题变化
 * fasty.onThemeChanged((theme) => console.log('主题:', theme));
 * ```
 */
export const fasty = {
  // Shell / 系统
  shellOpenPath,
  shellShowInFolder,
  shellOpenUrl,
  shellTrashItem,
  shellBeep,
  showNotification,
  getPath,
  getFileIcon,
  getPlatform,
  getAppVersion,
  readCurrentFolderPath,
  readCurrentBrowserUrl,

  // 窗口
  showMainWindow,
  hideMainWindow,
  setWindowSize,
  setWindowAlwaysOnTop,
  getWindowType,
  showOpenDialog,
  showSaveDialog,
  isDarkMode,
  setExpendHeight,

  // 输入
  pasteText,
  pasteFile,
  typeString,

  // 数据存储
  db,

  // 剪贴板
  clipboard,

  // 屏幕
  getPrimaryDisplay,
  getAllDisplays,
  getCursorPosition,
  screenCapture,
  screenColorPick,

  // 文件系统
  fs,

  // 拖拽
  startDrag,

  // 插件间通信
  redirect,
  setFeature,
  removeFeature,

  // HTTP / 进程
  httpRequest,
  execCommand,
  spawnProcess,
  killProcess,

  // 子输入框
  setSubInput,
  removeSubInput,
  setSubInputValue,
  subInputFocus,
  subInputBlur,
  subInputSelect,

  // 搜索框推送
  onMainPush,

  // AI
  registerTool,

  // 事件
  onPluginEnter,
  onPluginOut,
  onPluginDetach,
  onThemeChanged,
  onClipboardChange,
  onPluginRedirect,
};

export default fasty;
