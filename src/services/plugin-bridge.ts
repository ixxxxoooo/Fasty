// @author ixxxxoooo
/**
 * 第三方插件 postMessage 桥接器（主应用侧）
 *
 * 职责：
 * 1. 监听来自插件 iframe 的 postMessage 请求
 * 2. 将请求转换为 Tauri IPC 调用（从 api-registry 自动派生）
 * 3. 将结果通过 postMessage 回传给插件
 * 4. 在调用前进行权限检查
 *
 * 通信协议：
 * - 请求:  { type: 'fasty-api-call', id, method, args }
 * - 响应:  { type: 'fasty-api-response', id, success, data?, error? }
 * - 事件:  { type: 'fasty-event', event, payload }
 * - Ready: { type: 'fasty-ready' }
 */

import { Channel, invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { logger } from '@/utils/logger';
import { createResourceScope } from '@/utils/resourceScope';
import { API_REGISTRY, FORWARDED_EVENTS } from './api-registry';
import { applyHostPinLabels } from './nativePinLabels';
import { canForwardPluginEvent } from './plugin-event-policy';

// ─────────────────────── 类型定义 ───────────────────────

/** 请求消息（插件 → 主应用） */
interface BridgeRequest {
  type: 'fasty-api-call'
  id: string
  method: string
  args: unknown[]
}

/** 响应消息（主应用 → 插件） */
interface BridgeResponse {
  type: 'fasty-api-response'
  id: string
  success: boolean
  data?: unknown
  error?: string
}

/** 事件消息（主应用 → 插件） */
interface BridgeEvent {
  type: 'fasty-event'
  event: string
  payload: unknown
}

/** API 方法处理函数签名 */
type ApiHandler = (pluginId: string, args: unknown[]) => Promise<unknown>;

/** 桥接器权限检查缓存：pluginId:permission → boolean，避免重复 IPC */
const _bridgePermissionCache = new Map<string, boolean>();

/** postMessage 允许的来源（同源 iframe + Tauri webview + asset 协议） */
const ALLOWED_MESSAGE_ORIGINS = new Set([
  window.location.origin,
  'null',
  'tauri://localhost',
  'https://asset.localhost',
  'http://asset.localhost',
  'asset://localhost',
]);

/**
 * 清除桥接器权限缓存
 * @param pluginId 插件 ID，不传则清除全部
 */
export function clearBridgePermissionCache(pluginId?: string): void {
  if (pluginId) {
    for (const key of _bridgePermissionCache.keys()) {
      if (key.startsWith(`${pluginId}:`))
        _bridgePermissionCache.delete(key);
    }
  }
  else {
    _bridgePermissionCache.clear();
  }
}

/**
 * 校验 postMessage 来源是否可信
 * @param origin 消息来源 origin
 */
function isAllowedMessageOrigin(origin: string): boolean {
  return ALLOWED_MESSAGE_ORIGINS.has(origin);
}

// ─────────────────────── 从注册表自动生成 API 处理器 ───────────────────────

/**
 * 从注册表自动构建 API 处理器映射
 *
 * 遍历 API_REGISTRY，为每个定义生成对应的桥接处理函数，
 * 自动完成权限检查、参数映射、pluginId 注入，不再手写。
 *
 * @param pluginId 当前插件 ID（用于权限校验和数据隔离）
 * @returns 方法名 → 处理函数的映射
 */
function buildApiHandlers(
  pluginId: string,
  postToIframe: (message: BridgeResponse | BridgeEvent) => void,
): Record<string, ApiHandler> {
  /**
   * 权限检查辅助函数（带缓存，避免每次 IPC 重复校验）
   * @param permission 所需权限标识
   */
  async function checkPermission(permission: string): Promise<void> {
    const cacheKey = `${pluginId}:${permission}`;
    if (_bridgePermissionCache.has(cacheKey)) {
      if (!_bridgePermissionCache.get(cacheKey)) {
        throw new Error(`权限不足: 插件 "${pluginId}" 未声明权限 "${permission}"`);
      }
      return;
    }

    const allowed = await invoke<boolean>('check_plugin_permission', {
      pluginId,
      permission,
    });
    _bridgePermissionCache.set(cacheKey, allowed);

    if (!allowed) {
      throw new Error(`权限不足: 插件 "${pluginId}" 未声明权限 "${permission}"`);
    }
  }

  const handlers: Record<string, ApiHandler> = {};

  // 从注册表自动生成所有处理器
  for (const [method, def] of Object.entries(API_REGISTRY)) {
    handlers[method] = async (_pid: string, args: unknown[]) => {
      // 权限检查
      if (def.permission) {
        await checkPermission(def.permission);
      }
      // 参数映射
      const params = def.mapArgs(...args);
      applyHostPinLabels(method, params);
      // 外部插件的每次 invoke 都由宿主注入可信 pluginId（覆盖插件自带的同名参数），
      // 使 Rust 侧 require_permission / 数据隔离能识别调用方，不会被当作系统调用放行
      if (def.invoke) {
        params.pluginId = pluginId;
        return invoke(def.invoke, params);
      }
      if (def.emitEvent) {
        return emit(def.emitEvent, params);
      }
      return undefined;
    };
  }

  // setSubInput 特殊处理（桥接模式下只 emit，不监听）
  handlers.setSubInput = async (_pid: string, args: unknown[]) => {
    const [placeholder, isFocus] = args as [string?, boolean?];
    await emit('sub-input-set', { pluginId, placeholder, isFocus: isFocus ?? true });
  };

  // ai.chatStream 特殊处理（Tauri Channel 流式 → postMessage 事件转发）
  handlers['ai.chatStream'] = async (_pid: string, args: unknown[]) => {
    const [options, streamId] = args as [Record<string, unknown>, string];

    // 权限检查
    if (API_REGISTRY['ai.chat']?.permission) {
      await checkPermission(API_REGISTRY['ai.chat'].permission);
    }

    // 创建 Tauri Channel，将流事件转发给 iframe
    const channel = new Channel<Record<string, unknown>>();
    channel.onmessage = (event: Record<string, unknown>) => {
      postToIframe({
        type: 'fasty-event',
        event: streamId,
        payload: event,
      });
    };

    // 发起流式请求
    const requestId = await invoke<string>('ai_chat_stream', {
      pluginId,
      messages: options.messages,
      model: options.model,
      tools: options.tools,
      maxTokens: options.maxTokens,
      temperature: options.temperature,
      onEvent: channel,
    });

    return requestId;
  };

  return handlers;
}

// ─────────────────────── 创建桥接器 ───────────────────────

/**
 * 创建并启动插件桥接器
 *
 * @param iframe iframe DOM 元素引用
 * @param pluginId 当前插件 ID
 * @param iframe 插件 iframe 元素
 * @param pluginId 插件 ID
 * @param enterPayload 初始进入载荷（含划词文本等）
 * @returns 清理函数（移除事件监听）
 */
export function createPluginBridge(
  iframe: HTMLIFrameElement,
  pluginId: string,
  enterPayload?: Record<string, unknown>,
): () => void {
  const scope = createResourceScope();
  const handlers = buildApiHandlers(pluginId, postToPlugin);

  /**
   * 向插件 iframe 发送消息
   * @param message 消息对象
   */
  function postToPlugin(message: BridgeResponse | BridgeEvent): void {
    if (!scope.disposed && iframe.contentWindow) {
      // srcdoc / asset iframe 的 origin 可能与宿主不同，用 * 并依赖 source 校验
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
    }
    catch (e) {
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
    if (!data || typeof data !== 'object')
      return;

    // 校验消息来源 origin，拒绝不可信来源
    if (!isAllowedMessageOrigin(event.origin))
      return;

    // 只处理来自本 iframe 的消息
    if (event.source !== iframe.contentWindow)
      return;

    if (
      data.type === 'fasty-api-call'
      && typeof data.id === 'string'
      && typeof data.method === 'string'
      && Array.isArray(data.args)
    ) {
      void handleApiCall(data as BridgeRequest);
    }
    else if (data.type === 'fasty-plugin-ready') {
      // SDK 就绪后再补发一次进入事件，覆盖时序竞态
      if (enterPayload) {
        postToPlugin({
          type: 'fasty-event',
          event: 'plugin-enter',
          payload: enterPayload,
        });
      }
      logger.info('plugin-bridge', `插件 ${pluginId} 已就绪`);
    }
  }

  // 注册 message 事件监听
  window.addEventListener('message', onMessage);

  // 主动推送初始上下文（含划词文本等进入参数）。
  // SDK 的 ready 消息在 iframe onload 之前就已发出，此时桥接器尚未建立、
  // message 监听尚未注册，ready 会被丢失；这里在桥接器建立时直接补发一次，
  // 保证 onPluginEnter 等回调一定能收到初始事件。
  postToPlugin({
    type: 'fasty-event',
    event: 'plugin-enter',
    payload: enterPayload ?? { pluginId },
  });

  // 声明式事件转发 — 从 FORWARDED_EVENTS 列表自动注册
  const setupEventForwarding = async (): Promise<void> => {
    try {
      for (const eventName of FORWARDED_EVENTS) {
        if (scope.disposed)
          return;
        const unlisten = await listen(eventName, (event) => {
          void canForwardPluginEvent(pluginId, eventName, event.payload)
            .then((allowed) => {
              if (allowed)
                postToPlugin({ type: 'fasty-event', event: eventName, payload: event.payload });
            })
            .catch((error: unknown) => logger.warn('plugin-bridge', '事件权限检查失败', error));
        });
        scope.add(unlisten);
      }
    }
    catch (error: unknown) {
      logger.warn('plugin-bridge', '事件注册失败', error);
    }
  };
  void setupEventForwarding();

  // 返回清理函数
  return () => {
    window.removeEventListener('message', onMessage);
    scope.dispose();
    clearBridgePermissionCache(pluginId);
    logger.info('plugin-bridge', `插件桥接器已销毁: ${pluginId}`);
  };
}
