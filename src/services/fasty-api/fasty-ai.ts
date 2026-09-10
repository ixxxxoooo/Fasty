// @author ixxxxoooo
/**
 * AI 流式对话与 Function Calling（Tauri Channel 特殊处理）
 */

import { Channel, invoke } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';

import { logger } from '@/utils/logger';
import { callerPluginId, requirePermission } from './permission';

/** AI 流式事件类型 */
export interface AiStreamChunk {
  type: 'delta' | 'tool_call' | 'done' | 'error'
  content?: string
  reasoning_content?: string
  tool_call?: { id: string, call_type: string, function: { name: string, arguments: string } }
  request_id?: string
  usage?: { prompt_tokens?: number, completion_tokens?: number, total_tokens?: number }
  finish_reason?: string
  error?: string
}

/** AI 工具定义 */
export interface AiToolDef {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

/** AI 消息类型 */
export interface AiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content?: string
  reasoning_content?: string
  tool_calls?: Array<{ id: string, call_type: string, function: { name: string, arguments: string } }>
  tool_call_id?: string
}

/** Function Calling 工具处理器映射 */
export type ToolHandlers = Record<string, (args: Record<string, unknown>) => Promise<unknown>>;

/** 可中止的 AI 流式请求 */
export interface AiAbortable extends Promise<void> {
  abort: () => void
}

/** AI 对话选项 */
export interface AiChatOptions {
  messages: AiMessage[]
  model?: string
  tools?: AiToolDef[]
  toolHandlers?: ToolHandlers
  maxTokens?: number
  temperature?: number
}

/** 待执行的 tool call 条目 */
interface PendingToolCall {
  id: string
  name: string
  arguments: string
}

/** tool call 循环上限 */
const MAX_TOOL_ROUNDS = 10;

/**
 * 从流式事件中收集 tool call
 * @param event 流式事件
 * @param pendingToolCalls 待执行 tool call 列表（原地追加）
 */
function collectToolCalls(event: AiStreamChunk, pendingToolCalls: PendingToolCall[]): void {
  if (event.type === 'tool_call' && event.tool_call) {
    pendingToolCalls.push({
      id: event.tool_call.id,
      name: event.tool_call.function.name,
      arguments: event.tool_call.function.arguments,
    });
  }
}

/**
 * 创建 Tauri Channel 并执行一轮流式对话
 * @returns 本轮收集到的 tool calls
 */
async function createStreamChannel(
  pluginId: string | null,
  chatMessages: AiMessage[],
  options: AiChatOptions,
  onChunk: (chunk: AiStreamChunk) => void,
  onRequestId: (id: string) => void,
): Promise<PendingToolCall[]> {
  const pendingToolCalls: PendingToolCall[] = [];

  await new Promise<void>((resolve, reject) => {
    const channel = new Channel<AiStreamChunk>();
    channel.onmessage = (event: AiStreamChunk) => {
      collectToolCalls(event, pendingToolCalls);

      if (event.type === 'done') {
        // 如果没有 tool_calls 或没有 handlers，直接完成
        if (pendingToolCalls.length === 0 || !options.toolHandlers) {
          onChunk(event);
        }
        resolve();
      }
      else if (event.type === 'error') {
        onChunk(event);
        reject(new Error(event.error || '流式错误'));
      }
      else {
        onChunk(event);
      }
    };

    invoke<string>('ai_chat_stream', {
      pluginId,
      messages: chatMessages,
      model: options.model,
      tools: options.tools,
      maxTokens: options.maxTokens,
      temperature: options.temperature,
      onEvent: channel,
    })
      .then(onRequestId)
      .catch(reject);
  });

  return pendingToolCalls;
}

/**
 * 执行一轮 tool call：调用 handlers 并将结果追加到消息列表
 */
async function executeToolCallRound(
  pendingToolCalls: PendingToolCall[],
  options: AiChatOptions,
  chatMessages: AiMessage[],
): Promise<void> {
  // 添加 assistant 的 tool_calls 消息
  chatMessages.push({
    role: 'assistant',
    content: '',
    tool_calls: pendingToolCalls.map(tc => ({
      id: tc.id,
      call_type: 'function',
      function: { name: tc.name, arguments: tc.arguments },
    })),
  });

  // 逐个执行工具
  for (const tc of pendingToolCalls) {
    const handler = options.toolHandlers?.[tc.name];
    if (handler) {
      try {
        const args = JSON.parse(tc.arguments || '{}');
        const result = await handler(args);
        chatMessages.push({
          role: 'tool',
          content: typeof result === 'string' ? result : JSON.stringify(result),
          tool_call_id: tc.id,
        });
      }
      catch (e: unknown) {
        logger.warn('fasty-ai', `AI 工具执行失败: ${tc.name}`, e);
        chatMessages.push({
          role: 'tool',
          content: `工具执行失败: ${e instanceof Error ? e.message : String(e)}`,
          tool_call_id: tc.id,
        });
      }
    }
    else {
      chatMessages.push({
        role: 'tool',
        content: `未找到工具处理器: ${tc.name}`,
        tool_call_id: tc.id,
      });
    }
  }
}

/**
 * AI 流式对话主循环 — 支持 Function Calling 自动多轮
 */
async function runAiChatWithToolLoop(
  pluginId: string | null,
  options: AiChatOptions,
  onChunk: (chunk: AiStreamChunk) => void,
  isAborted: () => boolean,
  onRequestId: (id: string) => void,
): Promise<void> {
  await requirePermission('ai', pluginId);

  const chatMessages: AiMessage[] = [...options.messages];

  for (let round = 0; round < MAX_TOOL_ROUNDS && !isAborted(); round++) {
    const pendingToolCalls = await createStreamChannel(pluginId, chatMessages, options, onChunk, onRequestId);

    if (pendingToolCalls.length > 0 && options.toolHandlers && !isAborted()) {
      await executeToolCallRound(pendingToolCalls, options, chatMessages);
      continue;
    }

    break;
  }
}

/**
 * AI 流式对话 — 通过 Tauri Channel 接收增量事件
 *
 * 支持 Function Calling 自动循环：
 * 1. 模型返回 tool_call 事件
 * 2. 如果传入了 toolHandlers，自动执行对应工具
 * 3. 将工具结果回传给模型继续生成
 *
 * @param options 对话参数
 * @param onChunk 流式事件回调
 * @returns 可中止的 Promise
 */
export function aiChatStream(options: AiChatOptions, onChunk: (chunk: AiStreamChunk) => void): AiAbortable {
  let requestId: string | null = null;
  let aborted = false;

  const pluginId = callerPluginId();
  let finishAbort!: () => void;
  const cancelled = new Promise<void>((resolve) => {
    finishAbort = resolve;
  });
  const abortRequest = (id: string): void => {
    void invoke('ai_abort', { pluginId, requestId: id }).catch((error: unknown) =>
      logger.warn('fasty-ai', '中止 AI 请求失败', error),
    );
  };
  const running = runAiChatWithToolLoop(
    pluginId,
    options,
    (chunk) => {
      if (!aborted)
        onChunk(chunk);
    },
    () => aborted,
    (id) => {
      requestId = id;
      if (aborted)
        abortRequest(id);
    },
  );
  const promise = Promise.race([running, cancelled]) as AiAbortable;
  promise.abort = () => {
    if (aborted)
      return;
    aborted = true;
    finishAbort();
    if (requestId)
      abortRequest(requestId);
  };

  return promise;
}

/**
 * 注册 AI 工具 — 让 AI Agent 可以调用插件能力
 * @param toolName 工具名称（snake_case）
 * @param handler 工具处理函数
 */
export async function registerTool(
  toolName: string,
  handler: (input: Record<string, unknown>) => Promise<unknown>,
): Promise<void> {
  await emit('ai-tool-register', { name: toolName });
  await listen<{ input: Record<string, unknown>, requestId: string }>(`ai-tool-call-${toolName}`, async (event) => {
    try {
      const result = await handler(event.payload.input);
      await emit(`ai-tool-result-${event.payload.requestId}`, { success: true, data: result });
    }
    catch (e: unknown) {
      logger.warn('fasty-ai', `AI 工具处理器失败: ${toolName}`, e);
      await emit(`ai-tool-result-${event.payload.requestId}`, { success: false, error: String(e) });
    }
  });
}
