// @author ixxxxoooo
/**
 * 统一插件 API 封装 — 类似 uTools 的 fasty 全局对象
 *
 * 所有可自动派生的 API 从 api-registry.ts（唯一真相源）自动生成，
 * 仅保留权限系统和签名特殊的方法（setSubInput / onMainPush / registerTool / on* 事件监听）手写。
 *
 * 权限系统：
 * - 敏感 API 在调用前会检查当前插件是否声明了所需权限
 * - 权限在 plugin.json 的 permissions 数组中声明
 * - 未声明权限时抛出 PermissionDeniedError
 */

import { invoke } from '@tauri-apps/api/core';
import { listen, emit } from '@tauri-apps/api/event';
import type {
  PluginEnterAction,
  MainPushResult,
  SubInputChangeDetail,
  ClipboardEntry,
} from '@/types';
import { logger } from '@/utils/logger';
import { API_REGISTRY } from './api-registry';

// ─────────────────────── 权限系统 ───────────────────────

/**
 * 权限拒绝错误 — 当插件调用未声明权限的 API 时抛出
 */
export class PermissionDeniedError extends Error {
  public readonly pluginId: string;
  public readonly permission: string;

  constructor(pluginId: string, permission: string) {
    super(`插件 "${pluginId}" 未声明权限 "${permission}"，请在 plugin.json 的 permissions 中添加`);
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

// ─────────────────────── 从注册表自动生成 API 调用函数 ───────────────────────

/**
 * 从注册表定义自动生成一个 API 调用函数
 * @param methodName 注册表中的方法名
 * @returns 异步调用函数
 */
function createApiCaller(methodName: string): (...args: any[]) => Promise<any> {
  const def = API_REGISTRY[methodName];
  if (!def) throw new Error(`API "${methodName}" 未在注册表中定义`);

  return async (...args: unknown[]) => {
    // 权限检查
    if (def.permission) {
      await requirePermission(def.permission);
    }
    // 参数映射
    const params = def.mapArgs(...args);
    // 注入 pluginId
    if (def.injectPluginId) {
      params.pluginId = callerPluginId();
    }
    // 日志（debug 级别，避免生产环境日志噪声）
    logger.debug('fasty-api', `${methodName}: ${JSON.stringify(args).slice(0, 120)}`);
    // 执行
    if (def.invoke) {
      return invoke(def.invoke, params);
    } else if (def.emitEvent) {
      return emit(def.emitEvent, params);
    }
  };
}

/** 批量从注册表生成全部 API 调用函数 */
const _apiCallers = new Map<string, (...args: any[]) => Promise<any>>();
for (const methodName of Object.keys(API_REGISTRY)) {
  _apiCallers.set(methodName, createApiCaller(methodName));
}

/** 按方法名获取自动生成的 API 调用函数 */
function api(method: string): (...args: any[]) => Promise<any> {
  const fn = _apiCallers.get(method);
  if (!fn) throw new Error(`API "${method}" 未注册`);
  return fn;
}

// ─────────────────────── 特殊方法（手写保留） ───────────────────────

type UnlistenFn = () => void;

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
 * 注册搜索框推送回调 — 当用户在搜索框输入时，插件可以推送候选结果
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

// ─────────────────────── 事件监听 API（手写保留） ───────────────────────

/**
 * 监听插件进入事件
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

// ─────────────────────── 导出统一对象 ───────────────────────

/**
 * Fasty 统一插件 API 对象
 *
 * 类似 uTools 的 `utools` 全局对象，所有插件通过此对象调用系统级能力。
 * 大部分方法从 api-registry.ts 自动生成，少数签名特殊的方法手写保留。
 *
 * @example
 * ```typescript
 * import { fasty } from '@/services/fasty-api';
 *
 * // 打开文件
 * await fasty.shellOpenPath('/path/to/file');
 *
 * // 读取插件数据
 * const data = await fasty.db.get('config');
 *
 * // 发送 HTTP 请求
 * const resp = await fasty.httpRequest({ url: 'https://api.example.com' });
 * ```
 */
export const fasty = {
  // ─── 从注册表自动派生的 API ───

  // Shell / 系统
  shellOpenPath:          api('shell.openPath'),
  shellShowInFolder:      api('shell.showInFolder'),
  shellOpenUrl:           api('shell.openUrl'),
  shellTrashItem:         api('shell.trashItem'),
  shellBeep:              api('shellBeep'),
  showNotification:       api('showNotification'),
  getPath:                api('getPath'),
  getFileIcon:            api('getFileIcon'),
  getPlatform:            api('getPlatform'),
  getAppVersion:          api('getAppVersion'),
  readCurrentFolderPath:  api('readCurrentFolderPath'),
  readCurrentBrowserUrl:  api('readCurrentBrowserUrl'),

  // 窗口
  showMainWindow:         api('showMainWindow'),
  hideMainWindow:         api('hideMainWindow'),
  setWindowSize:          api('setWindowSize'),
  setWindowAlwaysOnTop:   api('setWindowAlwaysOnTop'),
  getWindowType:          api('getWindowType'),
  showOpenDialog:         api('showOpenDialog'),
  showSaveDialog:         api('showSaveDialog'),
  isDarkMode:             api('isDarkMode'),
  setExpendHeight:        api('setExpendHeight'),

  // 输入
  pasteText:              api('pasteText'),
  pasteFile:              api('pasteFile'),
  typeString:             api('typeString'),

  // 数据存储（嵌套对象）
  db: {
    put:    api('db.put'),
    get:    api('db.get'),
    remove: api('db.remove'),
    list:   api('db.list'),
    clear:  api('db.clear'),
  },

  // 剪贴板（嵌套对象）
  clipboard: {
    getHistory:      api('clipboard.getHistory'),
    getFavorites:    api('clipboard.getFavorites'),
    write:           api('clipboard.write'),
    search:          api('clipboard.search'),
    add:             api('clipboard.add'),
    remove:          api('clipboard.remove'),
    clear:           api('clipboard.clear'),
    togglePin:       api('clipboard.togglePin'),
    toggleFavorite:  api('clipboard.toggleFavorite'),
    readImage:       api('clipboard.readImage'),
  },

  // 屏幕
  getPrimaryDisplay:      api('getPrimaryDisplay'),
  getAllDisplays:          api('getAllDisplays'),
  getCursorPosition:      api('getCursorPosition'),
  screenCapture:          api('screenCapture'),
  screenColorPick:        api('screenColorPick'),

  // 文件系统（嵌套对象）
  fs: {
    readFile:     api('fs.readFile'),
    writeFile:    api('fs.writeFile'),
    readDir:      api('fs.readDir'),
    fileExists:   api('fs.fileExists'),
    fileMetadata: api('fs.fileMetadata'),
    rename:       api('fs.rename'),
    copy:         api('fs.copy'),
    delete:       api('fs.delete'),
    mkdir:        api('fs.mkdir'),
    writeBinary:  api('fs.writeBinary'),
  },

  // 拖拽
  startDrag:              api('startDrag'),

  // 插件间通信
  redirect:               api('redirect'),
  setFeature:             api('setFeature'),
  removeFeature:          api('removeFeature'),

  // HTTP / 进程
  httpRequest:            api('httpRequest'),
  execCommand:            api('execCommand'),
  spawnProcess:           api('spawnProcess'),
  killProcess:            api('killProcess'),

  // 后台任务
  registerBackgroundTask: api('registerBackgroundTask'),
  startBackgroundTasks:   api('startBackgroundTasks'),
  stopBackgroundTasks:    api('stopBackgroundTasks'),

  // 工具 API
  tools: {
    formatJson:   api('tools.formatJson'),
    base64Encode: api('tools.base64Encode'),
    base64Decode: api('tools.base64Decode'),
    computeHash:  api('tools.computeHash'),
  },

  // ─── v11 新增底层能力 ───

  // 文件系统增强
  // (嵌套到 fs 对象中)

  // 剪贴板增强
  // (嵌套到 clipboard 对象中)

  // 系统硬件信息
  getDiskInfo:            api('getDiskInfo'),
  getBatteryInfo:         api('getBatteryInfo'),

  // 通知增强
  showNotificationWithId: api('showNotificationWithId'),

  // TTS 朗读
  tts: {
    speak:     api('tts.speak'),
    stop:      api('tts.stop'),
    getVoices: api('tts.getVoices'),
  },

  // OCR 文字识别
  ocr: {
    recognize: api('ocr.recognize'),
  },

  // 插件级全局快捷键
  registerGlobalShortcut:   api('registerGlobalShortcut'),
  unregisterGlobalShortcut: api('unregisterGlobalShortcut'),

  // WebSocket
  ws: {
    connect: api('ws.connect'),
    send:    api('ws.send'),
    close:   api('ws.close'),
  },

  // SSE
  sse: {
    connect: api('sse.connect'),
    close:   api('sse.close'),
  },

  // 流式命令
  streamCommand:     api('streamCommand'),
  streamCommandKill: api('streamCommandKill'),

  // 下载管理
  download: {
    file:   api('download.file'),
    pause:  api('download.pause'),
    resume: api('download.resume'),
    cancel: api('download.cancel'),
  },

  // 测速（流式下载/上传测带宽）
  speedTest: {
    download: api('speedTest.download'),
    upload:   api('speedTest.upload'),
  },

  // 图片处理
  image: {
    getInfo:   api('image.getInfo'),
    resize:    api('image.resize'),
    crop:      api('image.crop'),
    rotate:    api('image.rotate'),
    flip:      api('image.flip'),
    convert:   api('image.convert'),
    watermark: api('image.watermark'),
    adjust:    api('image.adjust'),
    blur:      api('image.blur'),
    grayscale: api('image.grayscale'),
  },

  // 内置浏览器
  ubrowser: {
    open:          api('ubrowser.open'),
    navigate:      api('ubrowser.navigate'),
    close:         api('ubrowser.close'),
    setSize:       api('ubrowser.setSize'),
    eval:          api('ubrowser.eval'),
    show:          api('ubrowser.show'),
    hide:          api('ubrowser.hide'),
    list:          api('ubrowser.list'),
    setAlwaysOnTop: api('ubrowser.setAlwaysOnTop'),
  },

  // ─── 特殊方法（手写保留） ───

  // 子输入框
  setSubInput,
  removeSubInput:         api('removeSubInput'),
  setSubInputValue:       api('setSubInputValue'),
  subInputFocus:          api('subInputFocus'),
  subInputBlur:           api('subInputBlur'),
  subInputSelect:         api('subInputSelect'),

  // 搜索框推送
  onMainPush,

  // AI
  registerTool,

  // 事件监听
  onPluginEnter,
  onPluginOut,
  onPluginDetach,
  onThemeChanged,
  onClipboardChange,
  onPluginRedirect,
};

export default fasty;
