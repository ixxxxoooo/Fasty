// @author ixxxxoooo
/**
 * 插件 API 声明式注册表 — 唯一真相源（Single Source of Truth）
 *
 * 所有插件可调用的 API 在此统一定义：
 * - invoke 命令名
 * - 所需权限
 * - 参数映射规则
 * - 是否需要 pluginId 注入
 *
 * fasty-api.ts / plugin-bridge.ts / fasty-sdk.js 均从此注册表派生，
 * 新增 API 只需改这一个文件。
 */

// ─────────────────────── 类型定义 ───────────────────────

/** API 定义 — 描述单个 API 方法的完整规格 */
export interface ApiDefinition {
  /** Tauri invoke 命令名，为 null 表示走 emit 事件 */
  invoke: string | null;
  /** 所需权限标识，undefined 表示无需权限 */
  permission?: string;
  /** 是否自动注入 pluginId 参数（数据隔离或 Rust 侧审计用） */
  injectPluginId?: boolean;
  /** 参数映射：将 SDK 传入的 args 数组转换为 invoke/emit 的参数对象 */
  mapArgs: (...args: any[]) => Record<string, unknown>;
  /** emit 模式的事件名（invoke 为 null 时使用） */
  emitEvent?: string;
}

/** SDK 方法元数据 — 用于自动生成 fasty-sdk.js */
export interface SdkMethodMeta {
  /** SDK 方法名（如 "shell.openPath"） */
  method: string;
  /** 挂载到 fasty 对象的路径，'.' 分隔表示嵌套（如 "db.put" → fasty.db.put） */
  path: string;
  /** 参数名列表（用于生成 function(a, b) 签名） */
  params: string[];
}

// ─────────────────────── 需要桥接器转发的事件列表 ───────────────────────

/** plugin-bridge 自动转发到 iframe 的事件名列表 */
export const FORWARDED_EVENTS = [
  'theme-changed',
  'plugin-enter',
  'plugin-out',
  'plugin-detach',
  'clipboard-change',
  'plugin-redirect',
  'sub-input-change',
  'background-task-tick',
  'notification-click',
  'plugin-shortcut-triggered',
  'ws-message',
  'sse-event',
  'stream-command',
  'download-progress',
  'speed-test-progress',
] as const;

// ─────────────────────── API 注册表 ───────────────────────

/**
 * 全局 API 注册表
 * key = SDK 调用方法名（同时也是 postMessage 桥接的 method 名）
 * value = 该 API 的完整规格
 */
export const API_REGISTRY: Record<string, ApiDefinition> = {

  // ─── 数据存储 API（自动隔离到当前插件 ID） ───

  'db.put': {
    invoke: 'db_put',
    injectPluginId: true,
    mapArgs: (key: string, value: string) => ({ key, value }),
  },
  'db.get': {
    invoke: 'db_get',
    injectPluginId: true,
    mapArgs: (key: string) => ({ key }),
  },
  'db.remove': {
    invoke: 'db_remove',
    injectPluginId: true,
    mapArgs: (key: string) => ({ key }),
  },
  'db.list': {
    invoke: 'db_list',
    injectPluginId: true,
    mapArgs: (prefix?: string) => ({ prefix }),
  },
  'db.clear': {
    invoke: 'db_clear',
    injectPluginId: true,
    mapArgs: () => ({}),
  },

  // ─── 剪贴板 API ───

  'clipboard.getHistory': {
    invoke: 'get_clipboard_history',
    permission: 'clipboard.read',
    mapArgs: (limit?: number, contentType?: string) => ({ limit: limit ?? 100, contentType }),
  },
  'clipboard.getFavorites': {
    invoke: 'get_clipboard_favorites',
    permission: 'clipboard.read',
    mapArgs: (limit?: number) => ({ limit: limit ?? 100 }),
  },
  'clipboard.write': {
    invoke: 'write_to_clipboard',
    permission: 'clipboard.write',
    mapArgs: (content: string) => ({ content }),
  },
  'clipboard.search': {
    invoke: 'search_clipboard',
    permission: 'clipboard.read',
    mapArgs: (query: string, limit?: number) => ({ query, limit: limit ?? 50 }),
  },
  'clipboard.add': {
    invoke: 'add_clipboard_entry',
    permission: 'clipboard.write',
    mapArgs: (content: string, contentType?: string) => ({ content, contentType: contentType ?? 'text' }),
  },
  'clipboard.remove': {
    invoke: 'delete_clipboard_entry',
    permission: 'clipboard.write',
    mapArgs: (id: number) => ({ id }),
  },
  'clipboard.clear': {
    invoke: 'clear_clipboard_history',
    permission: 'clipboard.write',
    mapArgs: () => ({}),
  },
  'clipboard.togglePin': {
    invoke: 'toggle_clipboard_pin',
    permission: 'clipboard.write',
    mapArgs: (id: number) => ({ id }),
  },
  'clipboard.toggleFavorite': {
    invoke: 'toggle_clipboard_favorite',
    permission: 'clipboard.write',
    mapArgs: (id: number) => ({ id }),
  },

  // ─── Shell / 系统 API ───

  'shell.openPath': {
    invoke: 'shell_open_path',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'shell.openUrl': {
    invoke: 'shell_open_url',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (url: string) => ({ url }),
  },
  'shell.showInFolder': {
    invoke: 'shell_show_in_folder',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'shell.trashItem': {
    invoke: 'shell_trash_item',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'shellBeep': {
    invoke: 'shell_beep',
    mapArgs: () => ({}),
  },
  'showNotification': {
    invoke: 'show_notification',
    mapArgs: (title: string, body: string) => ({ title, body }),
  },
  'getPath': {
    invoke: 'get_path',
    mapArgs: (name: string) => ({ name }),
  },
  'getFileIcon': {
    invoke: 'get_file_icon',
    mapArgs: (path: string) => ({ path }),
  },
  'getPlatform': {
    invoke: 'get_platform',
    mapArgs: () => ({}),
  },
  'getAppVersion': {
    invoke: 'get_app_version',
    mapArgs: () => ({}),
  },
  'readCurrentFolderPath': {
    invoke: 'read_current_folder_path',
    mapArgs: () => ({}),
  },
  'readCurrentBrowserUrl': {
    invoke: 'read_current_browser_url',
    mapArgs: () => ({}),
  },

  // ─── 窗口 API ───

  'showMainWindow': {
    invoke: 'show_main_window',
    mapArgs: () => ({}),
  },
  'hideMainWindow': {
    invoke: 'hide_window',
    mapArgs: () => ({}),
  },
  'setWindowSize': {
    invoke: 'set_window_size',
    mapArgs: (width: number, height: number) => ({ width, height }),
  },
  'setWindowAlwaysOnTop': {
    invoke: 'set_window_always_on_top',
    mapArgs: (flag: boolean) => ({ flag }),
  },
  'getWindowType': {
    invoke: 'get_window_type',
    mapArgs: () => ({}),
  },
  'showOpenDialog': {
    invoke: 'show_open_dialog',
    mapArgs: (options?: unknown) => ({ options: options ?? {} }),
  },
  'showSaveDialog': {
    invoke: 'show_save_dialog',
    mapArgs: (options?: unknown) => ({ options: options ?? {} }),
  },
  'isDarkMode': {
    invoke: 'is_dark_mode',
    mapArgs: () => ({}),
  },
  'setExpendHeight': {
    invoke: 'set_expend_height',
    mapArgs: (height: number) => ({ height }),
  },

  // ─── 输入 API ───

  'pasteText': {
    invoke: 'paste_text',
    permission: 'clipboard.write',
    mapArgs: (text: string) => ({ text }),
  },
  'pasteFile': {
    invoke: 'paste_file',
    permission: 'clipboard.write',
    mapArgs: (path: string) => ({ path }),
  },
  'typeString': {
    invoke: 'type_string',
    mapArgs: (text: string) => ({ text }),
  },
  'simulatePaste': {
    invoke: 'simulate_paste',
    permission: 'input.simulate',
    mapArgs: (delayMs?: number) => ({ delay_ms: delayMs }),
  },

  // ─── 屏幕 API ───

  'getPrimaryDisplay': {
    invoke: 'get_primary_display',
    permission: 'screen',
    mapArgs: () => ({}),
  },
  'getAllDisplays': {
    invoke: 'get_all_displays',
    permission: 'screen',
    mapArgs: () => ({}),
  },
  'getCursorPosition': {
    invoke: 'get_cursor_position',
    mapArgs: () => ({}),
  },
  'screenCapture': {
    invoke: 'screen_capture',
    permission: 'screen',
    mapArgs: (savePath?: string) => ({ savePath }),
  },
  'screenColorPick': {
    invoke: 'screen_color_pick',
    permission: 'screen',
    mapArgs: () => ({}),
  },

  // ─── 文件系统 API ───

  'fs.readFile': {
    invoke: 'read_file',
    permission: 'fs.read',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'fs.writeFile': {
    invoke: 'write_file',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (path: string, content: string) => ({ path, content }),
  },
  'fs.readDir': {
    invoke: 'read_dir',
    permission: 'fs.read',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'fs.fileExists': {
    invoke: 'file_exists',
    permission: 'fs.read',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'fs.fileMetadata': {
    invoke: 'file_metadata',
    permission: 'fs.read',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },

  // ─── 拖拽 API ───

  'startDrag': {
    invoke: 'start_drag',
    permission: 'filesystem',
    mapArgs: (paths: string | string[]) => ({ paths: Array.isArray(paths) ? paths : [paths] }),
  },

  // ─── HTTP / 进程 API ───

  'httpRequest': {
    invoke: 'http_request',
    permission: 'network',
    injectPluginId: true,
    mapArgs: (options: unknown) => ({ options }),
  },
  'execCommand': {
    invoke: 'exec_command',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (cmd: string, args?: string[]) => ({ cmd, args: args ?? [] }),
  },
  'spawnProcess': {
    invoke: 'spawn_process',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (cmd: string, args?: string[]) => ({ cmd, args: args ?? [] }),
  },
  'killProcess': {
    invoke: 'kill_process',
    permission: 'shell',
    injectPluginId: true,
    mapArgs: (pid: number) => ({ pid }),
  },

  // ─── 插件间通信 / 动态指令（emit 模式） ───

  'redirect': {
    invoke: null,
    emitEvent: 'plugin-redirect',
    mapArgs: (target: string | [string, string], payload?: unknown) => {
      if (Array.isArray(target)) {
        return { pluginName: target[0], cmdLabel: target[1], payload };
      }
      return { pluginId: target, payload };
    },
  },
  'setFeature': {
    invoke: null,
    emitEvent: 'feature-register',
    mapArgs: (feature: unknown) => feature as Record<string, unknown>,
  },
  'removeFeature': {
    invoke: null,
    emitEvent: 'feature-unregister',
    mapArgs: (code: string) => ({ code }),
  },

  // ─── 子输入框 API（emit 模式） ───

  'removeSubInput': {
    invoke: null,
    emitEvent: 'sub-input-remove',
    mapArgs: () => ({}),
  },
  'setSubInputValue': {
    invoke: null,
    emitEvent: 'sub-input-set-value',
    mapArgs: (text: string) => ({ text }),
  },
  'subInputFocus': {
    invoke: null,
    emitEvent: 'sub-input-focus',
    mapArgs: () => ({}),
  },
  'subInputBlur': {
    invoke: null,
    emitEvent: 'sub-input-blur',
    mapArgs: () => ({}),
  },
  'subInputSelect': {
    invoke: null,
    emitEvent: 'sub-input-select',
    mapArgs: () => ({}),
  },

  // ─── 后台任务 API ───

  'registerBackgroundTask': {
    invoke: 'register_background_task',
    injectPluginId: true,
    mapArgs: (taskName: string, intervalMs: number, command: string) => ({ taskName, intervalMs, command }),
  },
  'startBackgroundTasks': {
    invoke: 'start_background_tasks',
    injectPluginId: true,
    mapArgs: () => ({}),
  },
  'stopBackgroundTasks': {
    invoke: 'stop_background_tasks',
    injectPluginId: true,
    mapArgs: () => ({}),
  },

  // ─── 工具 API ───

  'tools.formatJson': {
    invoke: 'format_json',
    mapArgs: (input: string, indent?: number) => ({ input, indent: indent ?? 2 }),
  },
  'tools.base64Encode': {
    invoke: 'base64_encode',
    mapArgs: (input: string) => ({ input }),
  },
  'tools.base64Decode': {
    invoke: 'base64_decode',
    mapArgs: (input: string) => ({ input }),
  },
  'tools.computeHash': {
    invoke: 'compute_hash',
    mapArgs: (input: string, algorithm: string) => ({ input, algorithm }),
  },

  // ─── 文件系统增强 API（v11） ───

  'fs.rename': {
    invoke: 'fs_rename',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (from: string, to: string) => ({ from, to }),
  },
  'fs.copy': {
    invoke: 'fs_copy',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (from: string, to: string) => ({ from, to }),
  },
  'fs.delete': {
    invoke: 'fs_delete',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (path: string) => ({ path }),
  },
  'fs.mkdir': {
    invoke: 'fs_mkdir',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (path: string, recursive?: boolean) => ({ path, recursive: recursive ?? true }),
  },
  'fs.writeBinary': {
    invoke: 'fs_write_binary',
    permission: 'fs.write',
    injectPluginId: true,
    mapArgs: (path: string, base64Data: string) => ({ path, base64Data }),
  },

  // ─── 剪贴板增强 API ───

  'clipboard.readImage': {
    invoke: 'clipboard_read_image',
    permission: 'clipboard.read',
    mapArgs: () => ({}),
  },

  // ─── 系统硬件信息 API ───

  'getDiskInfo': {
    invoke: 'get_disk_info',
    mapArgs: () => ({}),
  },
  'getBatteryInfo': {
    invoke: 'get_battery_info',
    mapArgs: () => ({}),
  },

  // ─── 通知增强 API ───

  'showNotificationWithId': {
    invoke: 'show_notification_with_id',
    mapArgs: (title: string, body: string, notificationId: string) => ({ title, body, notificationId }),
  },

  // ─── TTS 朗读 API ───

  'tts.speak': {
    invoke: 'tts_speak',
    mapArgs: (text: string, rate?: number, voice?: string) => ({ text, rate, voice }),
  },
  'tts.stop': {
    invoke: 'tts_stop',
    mapArgs: () => ({}),
  },
  'tts.getVoices': {
    invoke: 'tts_get_voices',
    mapArgs: () => ({}),
  },

  // ─── OCR API ───

  'ocr.recognize': {
    invoke: 'ocr_recognize',
    mapArgs: (imagePath: string, languages?: string[]) => ({ imagePath, languages }),
  },

  // ─── 插件级全局快捷键 API ───

  'registerGlobalShortcut': {
    invoke: 'register_plugin_global_shortcut',
    injectPluginId: true,
    mapArgs: (shortcut: string, callbackId: string) => ({ shortcut, callbackId }),
  },
  'unregisterGlobalShortcut': {
    invoke: 'unregister_plugin_global_shortcut',
    mapArgs: (shortcut: string) => ({ shortcut }),
  },

  // ─── 流式通信 API ───

  'ws.connect': {
    invoke: 'websocket_connect',
    permission: 'network',
    injectPluginId: true,
    mapArgs: (url: string) => ({ url }),
  },
  'ws.send': {
    invoke: 'websocket_send',
    mapArgs: (id: string, message: string) => ({ id, message }),
  },
  'ws.close': {
    invoke: 'websocket_close',
    mapArgs: (id: string) => ({ id }),
  },
  'sse.connect': {
    invoke: 'sse_connect',
    permission: 'network',
    injectPluginId: true,
    mapArgs: (url: string, headers?: Record<string, string>) => ({ url, headers }),
  },
  'sse.close': {
    invoke: 'sse_close',
    mapArgs: (id: string) => ({ id }),
  },

  // ─── 流式命令输出 API ───

  'streamCommand': {
    invoke: 'stream_command',
    permission: 'shell.execute',
    injectPluginId: true,
    mapArgs: (cmd: string, args?: string[]) => ({ cmd, args: args ?? [] }),
  },
  'streamCommandKill': {
    invoke: 'stream_command_kill',
    mapArgs: (id: string) => ({ id }),
  },

  // ─── 下载管理 API ───

  'download.file': {
    invoke: 'download_file',
    permission: 'network',
    injectPluginId: true,
    mapArgs: (url: string, savePath: string, headers?: Record<string, string>) => ({ url, savePath, headers }),
  },
  'download.pause': {
    invoke: 'download_pause',
    mapArgs: (id: string) => ({ id }),
  },
  'download.resume': {
    invoke: 'download_resume',
    mapArgs: (id: string) => ({ id }),
  },
  'download.cancel': {
    invoke: 'download_cancel',
    mapArgs: (id: string) => ({ id }),
  },

  // ─── 测速 API（流式下载/上传测带宽） ───

  'speedTest.download': {
    invoke: 'speed_test_download',
    permission: 'network',
    mapArgs: (url: string, durationMs?: number) => ({ url, durationMs }),
  },
  'speedTest.upload': {
    invoke: 'speed_test_upload',
    permission: 'network',
    mapArgs: (url: string, durationMs?: number) => ({ url, durationMs }),
  },

  // ─── 图片处理 API ───

  'image.getInfo': {
    invoke: 'image_get_info',
    mapArgs: (path: string) => ({ path }),
  },
  'image.resize': {
    invoke: 'image_resize',
    mapArgs: (inputPath: string, outputPath: string, width: number, height: number, maintainAspect?: boolean) =>
      ({ inputPath, outputPath, width, height, maintainAspect }),
  },
  'image.crop': {
    invoke: 'image_crop',
    mapArgs: (inputPath: string, outputPath: string, x: number, y: number, width: number, height: number) =>
      ({ inputPath, outputPath, x, y, width, height }),
  },
  'image.rotate': {
    invoke: 'image_rotate',
    mapArgs: (inputPath: string, outputPath: string, degrees: number) =>
      ({ inputPath, outputPath, degrees }),
  },
  'image.flip': {
    invoke: 'image_flip',
    mapArgs: (inputPath: string, outputPath: string, horizontal: boolean) =>
      ({ inputPath, outputPath, horizontal }),
  },
  'image.convert': {
    invoke: 'image_convert',
    mapArgs: (inputPath: string, outputPath: string, quality?: number) =>
      ({ inputPath, outputPath, quality }),
  },
  'image.watermark': {
    invoke: 'image_watermark',
    mapArgs: (inputPath: string, outputPath: string, text: string, position?: string, opacity?: number) =>
      ({ inputPath, outputPath, text, position, opacity }),
  },
  'image.adjust': {
    invoke: 'image_adjust',
    mapArgs: (inputPath: string, outputPath: string, brightness?: number, contrast?: number) =>
      ({ inputPath, outputPath, brightness, contrast }),
  },
  'image.blur': {
    invoke: 'image_blur',
    mapArgs: (inputPath: string, outputPath: string, sigma: number) =>
      ({ inputPath, outputPath, sigma }),
  },
  'image.grayscale': {
    invoke: 'image_grayscale',
    mapArgs: (inputPath: string, outputPath: string) =>
      ({ inputPath, outputPath }),
  },

  // ─── 内置浏览器 API ───

  'ubrowser.open': {
    invoke: 'ubrowser_open',
    mapArgs: (url: string, options?: unknown) => ({ url, options }),
  },
  'ubrowser.navigate': {
    invoke: 'ubrowser_navigate',
    mapArgs: (id: string, url: string) => ({ id, url }),
  },
  'ubrowser.close': {
    invoke: 'ubrowser_close',
    mapArgs: (id: string) => ({ id }),
  },
  'ubrowser.setSize': {
    invoke: 'ubrowser_set_size',
    mapArgs: (id: string, width: number, height: number) => ({ id, width, height }),
  },
  'ubrowser.eval': {
    invoke: 'ubrowser_eval',
    mapArgs: (id: string, script: string) => ({ id, script }),
  },
  'ubrowser.show': {
    invoke: 'ubrowser_show',
    mapArgs: (id: string) => ({ id }),
  },
  'ubrowser.hide': {
    invoke: 'ubrowser_hide',
    mapArgs: (id: string) => ({ id }),
  },
  'ubrowser.list': {
    invoke: 'ubrowser_list',
    mapArgs: () => ({}),
  },
  'ubrowser.setAlwaysOnTop': {
    invoke: 'ubrowser_set_always_on_top',
    mapArgs: (id: string, flag: boolean) => ({ id, flag }),
  },

  // ─── AI API ───

  'ai.chat': {
    invoke: 'ai_chat',
    permission: 'ai',
    injectPluginId: true,
    mapArgs: (options: { messages: unknown[]; model?: string; tools?: unknown[]; maxTokens?: number; temperature?: number }) => ({
      messages: options.messages,
      model: options.model,
      tools: options.tools,
      maxTokens: options.maxTokens,
      temperature: options.temperature,
    }),
  },
  'ai.getModels': {
    invoke: 'ai_get_models',
    permission: 'ai',
    injectPluginId: true,
    mapArgs: () => ({}),
  },
  'ai.getConfig': {
    invoke: 'ai_get_config',
    mapArgs: () => ({}),
  },
  'ai.abort': {
    invoke: 'ai_abort',
    permission: 'ai',
    injectPluginId: true,
    mapArgs: (requestId: string) => ({ requestId }),
  },
  'ai.imageGenerate': {
    invoke: 'ai_image_generate',
    permission: 'ai',
    injectPluginId: true,
    mapArgs: (prompt: string, size?: string) => ({ prompt, size }),
  },
};

// ─────────────────────── SDK 元数据（用于 gen-sdk 脚本） ───────────────────────

/**
 * SDK 方法元数据列表 — 描述 fasty-sdk.js 中每个方法的签名
 * 顺序即 SDK 对象中的定义顺序
 */
export const SDK_METHODS: SdkMethodMeta[] = [
  // 数据存储
  { method: 'db.put',        path: 'db.put',        params: ['key', 'value'] },
  { method: 'db.get',        path: 'db.get',        params: ['key'] },
  { method: 'db.remove',     path: 'db.remove',     params: ['key'] },
  { method: 'db.list',       path: 'db.list',       params: ['prefix'] },
  { method: 'db.clear',      path: 'db.clear',      params: [] },
  // 剪贴板
  { method: 'clipboard.getHistory',      path: 'clipboard.getHistory',      params: ['limit', 'contentType'] },
  { method: 'clipboard.getFavorites',    path: 'clipboard.getFavorites',    params: ['limit'] },
  { method: 'clipboard.write',          path: 'clipboard.write',          params: ['content'] },
  { method: 'clipboard.search',         path: 'clipboard.search',         params: ['query', 'limit'] },
  { method: 'clipboard.add',            path: 'clipboard.add',            params: ['content', 'contentType'] },
  { method: 'clipboard.remove',         path: 'clipboard.remove',         params: ['id'] },
  { method: 'clipboard.clear',          path: 'clipboard.clear',          params: [] },
  { method: 'clipboard.togglePin',      path: 'clipboard.togglePin',      params: ['id'] },
  { method: 'clipboard.toggleFavorite', path: 'clipboard.toggleFavorite', params: ['id'] },
  // Shell / 系统
  { method: 'shell.openPath',      path: 'shellOpenPath',          params: ['path'] },
  { method: 'shell.openUrl',       path: 'shellOpenUrl',           params: ['url'] },
  { method: 'shell.showInFolder',  path: 'shellShowInFolder',      params: ['path'] },
  { method: 'shell.trashItem',     path: 'shellTrashItem',         params: ['path'] },
  { method: 'shellBeep',           path: 'shellBeep',              params: [] },
  { method: 'showNotification',    path: 'showNotification',       params: ['title', 'body'] },
  { method: 'getPath',             path: 'getPath',                params: ['name'] },
  { method: 'getFileIcon',         path: 'getFileIcon',            params: ['path'] },
  { method: 'getPlatform',         path: 'getPlatform',            params: [] },
  { method: 'getAppVersion',       path: 'getAppVersion',          params: [] },
  { method: 'readCurrentFolderPath', path: 'readCurrentFolderPath', params: [] },
  { method: 'readCurrentBrowserUrl', path: 'readCurrentBrowserUrl', params: [] },
  // 窗口
  { method: 'showMainWindow',      path: 'showMainWindow',         params: [] },
  { method: 'hideMainWindow',      path: 'hideMainWindow',         params: [] },
  { method: 'setWindowSize',       path: 'setWindowSize',          params: ['width', 'height'] },
  { method: 'setWindowAlwaysOnTop', path: 'setWindowAlwaysOnTop',  params: ['flag'] },
  { method: 'getWindowType',       path: 'getWindowType',          params: [] },
  { method: 'showOpenDialog',      path: 'showOpenDialog',         params: ['options'] },
  { method: 'showSaveDialog',      path: 'showSaveDialog',         params: ['options'] },
  { method: 'isDarkMode',          path: 'isDarkMode',             params: [] },
  { method: 'setExpendHeight',     path: 'setExpendHeight',        params: ['height'] },
  // 输入
  { method: 'pasteText',           path: 'pasteText',              params: ['text'] },
  { method: 'pasteFile',           path: 'pasteFile',              params: ['path'] },
  { method: 'typeString',          path: 'typeString',             params: ['text'] },
  { method: 'simulatePaste',       path: 'simulatePaste',          params: ['delayMs'] },
  // 屏幕
  { method: 'getPrimaryDisplay',   path: 'getPrimaryDisplay',      params: [] },
  { method: 'getAllDisplays',      path: 'getAllDisplays',          params: [] },
  { method: 'getCursorPosition',   path: 'getCursorPosition',      params: [] },
  { method: 'screenCapture',       path: 'screenCapture',          params: ['savePath'] },
  { method: 'screenColorPick',     path: 'screenColorPick',        params: [] },
  // 文件系统
  { method: 'fs.readFile',    path: 'fs.readFile',    params: ['path'] },
  { method: 'fs.writeFile',   path: 'fs.writeFile',   params: ['path', 'content'] },
  { method: 'fs.readDir',     path: 'fs.readDir',     params: ['path'] },
  { method: 'fs.fileExists',  path: 'fs.fileExists',  params: ['path'] },
  { method: 'fs.fileMetadata', path: 'fs.fileMetadata', params: ['path'] },
  // 拖拽
  { method: 'startDrag',      path: 'startDrag',      params: ['paths'] },
  // HTTP / 进程
  { method: 'httpRequest',    path: 'httpRequest',     params: ['options'] },
  { method: 'execCommand',    path: 'execCommand',     params: ['cmd', 'args'] },
  { method: 'spawnProcess',   path: 'spawnProcess',    params: ['cmd', 'args'] },
  { method: 'killProcess',    path: 'killProcess',     params: ['pid'] },
  // 插件间通信
  { method: 'redirect',       path: 'redirect',        params: ['target', 'payload'] },
  { method: 'setFeature',     path: 'setFeature',      params: ['feature'] },
  { method: 'removeFeature',  path: 'removeFeature',   params: ['code'] },
  // 子输入框（removeSubInput 等，setSubInput 特殊处理）
  { method: 'removeSubInput',   path: 'removeSubInput',   params: [] },
  { method: 'setSubInputValue', path: 'setSubInputValue', params: ['text'] },
  { method: 'subInputFocus',    path: 'subInputFocus',    params: [] },
  { method: 'subInputBlur',     path: 'subInputBlur',     params: [] },
  { method: 'subInputSelect',   path: 'subInputSelect',   params: [] },
  // 后台任务
  { method: 'registerBackgroundTask', path: 'registerBackgroundTask', params: ['taskName', 'intervalMs', 'command'] },
  { method: 'startBackgroundTasks',   path: 'startBackgroundTasks',   params: [] },
  { method: 'stopBackgroundTasks',    path: 'stopBackgroundTasks',    params: [] },
  // 工具
  { method: 'tools.formatJson',   path: 'tools.formatJson',   params: ['input', 'indent'] },
  { method: 'tools.base64Encode', path: 'tools.base64Encode', params: ['input'] },
  { method: 'tools.base64Decode', path: 'tools.base64Decode', params: ['input'] },
  { method: 'tools.computeHash',  path: 'tools.computeHash',  params: ['input', 'algorithm'] },

  // 文件系统增强（v11）
  { method: 'fs.rename',       path: 'fs.rename',       params: ['from', 'to'] },
  { method: 'fs.copy',         path: 'fs.copy',         params: ['from', 'to'] },
  { method: 'fs.delete',       path: 'fs.delete',       params: ['path'] },
  { method: 'fs.mkdir',        path: 'fs.mkdir',        params: ['path', 'recursive'] },
  { method: 'fs.writeBinary',  path: 'fs.writeBinary',  params: ['path', 'base64Data'] },
  // 剪贴板增强
  { method: 'clipboard.readImage', path: 'clipboard.readImage', params: [] },
  // 系统硬件
  { method: 'getDiskInfo',     path: 'getDiskInfo',     params: [] },
  { method: 'getBatteryInfo',  path: 'getBatteryInfo',  params: [] },
  // 通知增强
  { method: 'showNotificationWithId', path: 'showNotificationWithId', params: ['title', 'body', 'notificationId'] },
  // TTS
  { method: 'tts.speak',      path: 'tts.speak',       params: ['text', 'rate', 'voice'] },
  { method: 'tts.stop',       path: 'tts.stop',        params: [] },
  { method: 'tts.getVoices',  path: 'tts.getVoices',   params: [] },
  // OCR
  { method: 'ocr.recognize',  path: 'ocr.recognize',   params: ['imagePath', 'languages'] },
  // 插件级快捷键
  { method: 'registerGlobalShortcut',   path: 'registerGlobalShortcut',   params: ['shortcut', 'callbackId'] },
  { method: 'unregisterGlobalShortcut', path: 'unregisterGlobalShortcut', params: ['shortcut'] },
  // WebSocket
  { method: 'ws.connect',     path: 'ws.connect',      params: ['url'] },
  { method: 'ws.send',        path: 'ws.send',         params: ['id', 'message'] },
  { method: 'ws.close',       path: 'ws.close',        params: ['id'] },
  // SSE
  { method: 'sse.connect',    path: 'sse.connect',     params: ['url', 'headers'] },
  { method: 'sse.close',      path: 'sse.close',       params: ['id'] },
  // 流式命令
  { method: 'streamCommand',      path: 'streamCommand',      params: ['cmd', 'args'] },
  { method: 'streamCommandKill',  path: 'streamCommandKill',  params: ['id'] },
  // 下载管理
  { method: 'download.file',    path: 'download.file',    params: ['url', 'savePath', 'headers'] },
  { method: 'download.pause',   path: 'download.pause',   params: ['id'] },
  { method: 'download.resume',  path: 'download.resume',  params: ['id'] },
  { method: 'download.cancel',  path: 'download.cancel',  params: ['id'] },
  // 测速
  { method: 'speedTest.download', path: 'speedTest.download', params: ['url', 'durationMs'] },
  { method: 'speedTest.upload',   path: 'speedTest.upload',   params: ['url', 'durationMs'] },
  // 图片处理
  { method: 'image.getInfo',    path: 'image.getInfo',    params: ['path'] },
  { method: 'image.resize',     path: 'image.resize',     params: ['inputPath', 'outputPath', 'width', 'height', 'maintainAspect'] },
  { method: 'image.crop',       path: 'image.crop',       params: ['inputPath', 'outputPath', 'x', 'y', 'width', 'height'] },
  { method: 'image.rotate',     path: 'image.rotate',     params: ['inputPath', 'outputPath', 'degrees'] },
  { method: 'image.flip',       path: 'image.flip',       params: ['inputPath', 'outputPath', 'horizontal'] },
  { method: 'image.convert',    path: 'image.convert',    params: ['inputPath', 'outputPath', 'quality'] },
  { method: 'image.watermark',  path: 'image.watermark',  params: ['inputPath', 'outputPath', 'text', 'position', 'opacity'] },
  { method: 'image.adjust',     path: 'image.adjust',     params: ['inputPath', 'outputPath', 'brightness', 'contrast'] },
  { method: 'image.blur',       path: 'image.blur',       params: ['inputPath', 'outputPath', 'sigma'] },
  { method: 'image.grayscale',  path: 'image.grayscale',  params: ['inputPath', 'outputPath'] },
  // 内置浏览器
  { method: 'ubrowser.open',          path: 'ubrowser.open',          params: ['url', 'options'] },
  { method: 'ubrowser.navigate',      path: 'ubrowser.navigate',      params: ['id', 'url'] },
  { method: 'ubrowser.close',         path: 'ubrowser.close',         params: ['id'] },
  { method: 'ubrowser.setSize',       path: 'ubrowser.setSize',       params: ['id', 'width', 'height'] },
  { method: 'ubrowser.eval',          path: 'ubrowser.eval',          params: ['id', 'script'] },
  { method: 'ubrowser.show',          path: 'ubrowser.show',          params: ['id'] },
  { method: 'ubrowser.hide',          path: 'ubrowser.hide',          params: ['id'] },
  { method: 'ubrowser.list',          path: 'ubrowser.list',          params: [] },
  { method: 'ubrowser.setAlwaysOnTop', path: 'ubrowser.setAlwaysOnTop', params: ['id', 'flag'] },
  // AI
  { method: 'ai.chat',      path: 'ai.chat',      params: ['options'] },
  { method: 'ai.getModels',  path: 'ai.getModels',  params: [] },
  { method: 'ai.getConfig',  path: 'ai.getConfig',  params: [] },
  { method: 'ai.abort',      path: 'ai.abort',      params: ['requestId'] },
  { method: 'ai.imageGenerate', path: 'ai.imageGenerate', params: ['prompt', 'size'] },
];
