// @author ygw
/**
 * 第三方插件 postMessage 桥接器（主应用侧）
 *
 * 职责：
 * 1. 监听来自插件 iframe 的 postMessage 请求
 * 2. 将请求转换为 Tauri IPC 调用
 * 3. 将结果通过 postMessage 回传给插件
 * 4. 在调用前进行权限检查
 *
 * 通信协议：
 * - 请求:  { type: 'fasty-api-call', id, method, args }
 * - 响应:  { type: 'fasty-api-response', id, success, data?, error? }
 * - 事件:  { type: 'fasty-event', event, payload }
 * - Ready: { type: 'fasty-ready' }
 */

import { invoke } from '@tauri-apps/api/core';
import { listen, emit } from '@tauri-apps/api/event';
import { logger } from '@/utils/logger';

/** 请求消息（插件 → 主应用） */
interface BridgeRequest {
  type: 'fasty-api-call';
  id: string;
  method: string;
  args: unknown[];
}

/** 响应消息（主应用 → 插件） */
interface BridgeResponse {
  type: 'fasty-api-response';
  id: string;
  success: boolean;
  data?: unknown;
  error?: string;
}

/** 事件消息（主应用 → 插件） */
interface BridgeEvent {
  type: 'fasty-event';
  event: string;
  payload: unknown;
}

/**
 * API 方法映射表 — 将桥接方法名映射到实际 Tauri invoke 调用
 * key: SDK 方法名（如 "db.get"）
 * value: 处理函数，接收插件 ID + 参数，返回结果
 */
type ApiHandler = (pluginId: string, args: unknown[]) => Promise<unknown>;

/**
 * 构建 API 处理器映射
 *
 * @param pluginId 当前插件 ID（用于权限校验和数据隔离）
 * @returns 方法名 → 处理函数的映射
 */
function buildApiHandlers(pluginId: string): Record<string, ApiHandler> {
  /**
   * 权限检查辅助函数
   * @param permission 所需权限标识
   */
  async function requirePermission(permission: string): Promise<void> {
    const allowed = await invoke<boolean>('check_plugin_permission', {
      pluginId,
      permission,
    });
    if (!allowed) {
      throw new Error(`权限不足: 插件 "${pluginId}" 未声明权限 "${permission}"`);
    }
  }

  return {
    // ─── 数据存储 API（自动隔离到当前插件 ID） ───
    'db.put': async (_pid, args) => {
      const [key, value] = args as [string, string];
      return invoke('db_put', { pluginId, key, value });
    },
    'db.get': async (_pid, args) => {
      const [key] = args as [string];
      return invoke<string | null>('db_get', { pluginId, key });
    },
    'db.remove': async (_pid, args) => {
      const [key] = args as [string];
      return invoke('db_remove', { pluginId, key });
    },
    'db.list': async (_pid, args) => {
      const [prefix] = args as [string | undefined];
      return invoke('db_list', { pluginId, prefix });
    },
    'db.clear': async () => {
      return invoke('db_clear', { pluginId });
    },

    // ─── 剪贴板 API ───
    'clipboard.getHistory': async (_pid, args) => {
      await requirePermission('clipboard.read');
      const [limit, contentType] = args as [number?, string?];
      return invoke('get_clipboard_history', { limit: limit ?? 100, contentType });
    },
    'clipboard.write': async (_pid, args) => {
      await requirePermission('clipboard.write');
      const [content] = args as [string];
      return invoke('write_to_clipboard', { content });
    },
    'clipboard.search': async (_pid, args) => {
      await requirePermission('clipboard.read');
      const [query, limit] = args as [string, number?];
      return invoke('search_clipboard', { query, limit: limit ?? 50 });
    },

    // ─── Shell / 系统 API ───
    'shell.openPath': async (_pid, args) => {
      await requirePermission('shell.execute');
      const [path] = args as [string];
      return invoke('shell_open_path', { path, pluginId });
    },
    'shell.openUrl': async (_pid, args) => {
      await requirePermission('shell.execute');
      const [url] = args as [string];
      return invoke('shell_open_url', { url, pluginId });
    },
    'shell.showInFolder': async (_pid, args) => {
      await requirePermission('shell.execute');
      const [path] = args as [string];
      return invoke('shell_show_in_folder', { path, pluginId });
    },

    // ─── 通知 / 提示 ───
    'showNotification': async (_pid, args) => {
      const [title, body] = args as [string, string];
      return invoke('show_notification', { title, body });
    },
    'shellBeep': async () => {
      return invoke('shell_beep');
    },

    // ─── 窗口 API ───
    'hideMainWindow': async () => {
      return invoke('hide_window');
    },
    'isDarkMode': async () => {
      return invoke<boolean>('is_dark_mode');
    },
    'getAppVersion': async () => {
      return invoke<string>('get_app_version');
    },
    'getPlatform': async () => {
      return invoke('get_platform');
    },
    'getPath': async (_pid, args) => {
      const [name] = args as [string];
      return invoke<string>('get_path', { name });
    },

    // ─── 文件系统 API ───
    'fs.readFile': async (_pid, args) => {
      await requirePermission('fs.read');
      const [path] = args as [string];
      return invoke<string>('read_file', { path, pluginId });
    },
    'fs.writeFile': async (_pid, args) => {
      await requirePermission('fs.write');
      const [path, content] = args as [string, string];
      return invoke('write_file', { path, content, pluginId });
    },
    'fs.readDir': async (_pid, args) => {
      await requirePermission('fs.read');
      const [path] = args as [string];
      return invoke('read_dir', { path, pluginId });
    },
    'fs.fileExists': async (_pid, args) => {
      await requirePermission('fs.read');
      const [path] = args as [string];
      return invoke<boolean>('file_exists', { path, pluginId });
    },

    // ─── HTTP API ───
    'httpRequest': async (_pid, args) => {
      await requirePermission('network');
      const [options] = args as [unknown];
      return invoke('http_request', { options, pluginId });
    },

    // ─── 进程 API ───
    'execCommand': async (_pid, args) => {
      await requirePermission('shell.execute');
      const [cmd, cmdArgs] = args as [string, string[]?];
      return invoke('exec_command', { cmd, args: cmdArgs ?? [], pluginId });
    },

    // ─── 输入 API ───
    'pasteText': async (_pid, args) => {
      await requirePermission('clipboard.write');
      const [text] = args as [string];
      return invoke('paste_text', { text });
    },
    'typeString': async (_pid, args) => {
      const [text] = args as [string];
      return invoke('type_string', { text });
    },

    // ─── 插件间通信 ───
    'redirect': async (_pid, args) => {
      const [target, payload] = args as [string | [string, string], unknown?];
      if (Array.isArray(target)) {
        await emit('plugin-redirect', { pluginName: target[0], cmdLabel: target[1], payload });
      } else {
        await emit('plugin-redirect', { pluginId: target, payload });
      }
    },

    // ─── 屏幕 API ───
    'screenCapture': async (_pid, args) => {
      await requirePermission('screen');
      const [savePath] = args as [string?];
      return invoke<string>('screen_capture', { savePath });
    },
    'screenColorPick': async () => {
      await requirePermission('screen');
      return invoke('screen_color_pick');
    },

    // ─── 工具 API ───
    'tools.formatJson': async (_pid, args) => {
      const [input, indent] = args as [string, number?];
      return invoke('format_json', { input, indent: indent ?? 2 });
    },
    'tools.base64Encode': async (_pid, args) => {
      const [input] = args as [string];
      return invoke('base64_encode', { input });
    },
    'tools.base64Decode': async (_pid, args) => {
      const [input] = args as [string];
      return invoke('base64_decode', { input });
    },
    'tools.computeHash': async (_pid, args) => {
      const [input, algorithm] = args as [string, string];
      return invoke('compute_hash', { input, algorithm });
    },
  };
}

/**
 * 创建并启动插件桥接器
 *
 * @param iframe iframe DOM 元素引用
 * @param pluginId 当前插件 ID
 * @returns 清理函数（移除事件监听）
 */
export function createPluginBridge(
  iframe: HTMLIFrameElement,
  pluginId: string,
): () => void {
  const handlers = buildApiHandlers(pluginId);
  const eventUnlisteners: (() => void)[] = [];

  /**
   * 向插件 iframe 发送消息
   * @param message 消息对象
   */
  function postToPlugin(message: BridgeResponse | BridgeEvent): void {
    if (iframe.contentWindow) {
      iframe.contentWindow.postMessage(message, '*');
    }
  }

  /**
   * 处理来自插件的 API 调用请求
   * @param request 请求消息
   */
  async function handleApiCall(request: BridgeRequest): Promise<void> {
    const { id, method, args } = request;
    const handler = handlers[method];

    if (!handler) {
      postToPlugin({
        type: 'fasty-api-response',
        id,
        success: false,
        error: `未知 API 方法: ${method}`,
      });
      return;
    }

    try {
      const result = await handler(pluginId, args);
      postToPlugin({
        type: 'fasty-api-response',
        id,
        success: true,
        data: result,
      });
    } catch (e) {
      const errorMsg = e instanceof Error ? e.message : String(e);
      logger.warn('plugin-bridge', `API 调用失败: ${method} — ${errorMsg}`);
      postToPlugin({
        type: 'fasty-api-response',
        id,
        success: false,
        error: errorMsg,
      });
    }
  }

  /**
   * 主 message 事件处理器
   */
  function onMessage(event: MessageEvent): void {
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    // 只处理来自本 iframe 的消息
    if (event.source !== iframe.contentWindow) return;

    if (data.type === 'fasty-api-call') {
      void handleApiCall(data as BridgeRequest);
    } else if (data.type === 'fasty-plugin-ready') {
      // 插件 SDK 已初始化，发送初始上下文
      logger.info('plugin-bridge', `插件 ${pluginId} 已就绪`);
      postToPlugin({
        type: 'fasty-event',
        event: 'plugin-enter',
        payload: { pluginId },
      });
    }
  }

  // 注册 message 事件监听
  window.addEventListener('message', onMessage);

  // 转发主题变化事件到插件
  const setupEventForwarding = async () => {
    const unTheme = await listen<string>('theme-changed', (event) => {
      postToPlugin({
        type: 'fasty-event',
        event: 'theme-changed',
        payload: event.payload,
      });
    });
    eventUnlisteners.push(unTheme);

    // 转发插件进入/退出事件
    const unEnter = await listen('plugin-enter', (event) => {
      postToPlugin({
        type: 'fasty-event',
        event: 'plugin-enter',
        payload: event.payload,
      });
    });
    eventUnlisteners.push(unEnter);

    const unOut = await listen('plugin-out', (event) => {
      postToPlugin({
        type: 'fasty-event',
        event: 'plugin-out',
        payload: event.payload,
      });
    });
    eventUnlisteners.push(unOut);
  };

  void setupEventForwarding();

  // 返回清理函数
  return () => {
    window.removeEventListener('message', onMessage);
    eventUnlisteners.forEach((fn) => fn());
    eventUnlisteners.length = 0;
    logger.info('plugin-bridge', `插件桥接器已销毁: ${pluginId}`);
  };
}
