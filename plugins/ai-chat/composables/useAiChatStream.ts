// @author ixxxxoooo
// AI 助手 — 流式发送 / 停止 / 重新生成

import type { Ref } from 'vue';
import type { ComposerTranslation } from 'vue-i18n';
import type { AiChatData } from '../aiChatStore';
import type { AiStreamChunk } from '@/services/fasty-api';
import { ref } from 'vue';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { appendMessage, getActiveSession, getSession, newSession, popLastAssistant } from '../aiChatStore';
import { separateThinkingAndContent } from '../utils/thinkingParser';

export interface AiConfigState {
  enabled: boolean
  provider: string
  model: string
  has_api_key: boolean
}

export interface UseAiChatStreamOptions {
  data: Ref<AiChatData>
  inputText: Ref<string>
  selectedModel: Ref<string>
  reasoningEnabled: Ref<boolean>
  aiConfig: Ref<AiConfigState | null>
  isStreaming: Ref<boolean>
  followScroll: Ref<boolean>
  followReasoningScroll: Ref<boolean>
  scrollToBottom: (force?: boolean) => void
  t: ComposerTranslation
}

/**
 * 流式发送 / 停止 / 重新生成
 */
export function useAiChatStream(options: UseAiChatStreamOptions) {
  const {
    data,
    inputText,
    selectedModel,
    reasoningEnabled,
    aiConfig,
    isStreaming,
    followScroll,
    followReasoningScroll,
    scrollToBottom,
    t,
  } = options;
  const currentStreamContent = ref('');
  const currentReasoningContent = ref('');
  let streamSeq = 0;
  let activeStreamSession: string | null = null;
  let currentAbort: (() => void) | null = null;

  /** 根据深度思考开关解析实际发送模型 */
  function resolveModelToSend(): string | undefined {
    let modelToSend = selectedModel.value || undefined;
    if (reasoningEnabled.value) {
      if (!modelToSend && aiConfig.value?.provider === 'deepseek') {
        modelToSend = 'deepseek-v4-pro';
      }
      else if (modelToSend === 'deepseek-chat') {
        modelToSend = 'deepseek-v4-pro';
      }
    }
    else {
      if (!modelToSend && aiConfig.value?.provider === 'deepseek') {
        modelToSend = 'deepseek-chat';
      }
      else if (modelToSend === 'deepseek-reasoner' || modelToSend === 'deepseek-v4-pro') {
        modelToSend = 'deepseek-chat';
      }
      else if (modelToSend?.startsWith('o1') || modelToSend?.startsWith('o3')) {
        modelToSend = 'gpt-5-omni';
      }
    }
    return modelToSend;
  }

  /** 流式 chunk 中处理 delta 内容 */
  function handleDeltaChunk() {
    if (currentStreamContent.value.includes('<think>')) {
      const separated = separateThinkingAndContent(currentStreamContent.value);
      if (reasoningEnabled.value) {
        if (separated.reasoning) {
          currentReasoningContent.value = separated.reasoning;
        }
        currentStreamContent.value = separated.content;
      }
      else {
        currentStreamContent.value = separated.content;
      }
    }
    scrollToBottom();
  }

  /** 流式 chunk 完成时落盘消息 */
  function finalizeStreamMessage(sessionId: string, finishReason?: string) {
    if (currentStreamContent.value.includes('<think>')) {
      const separated = separateThinkingAndContent(currentStreamContent.value);
      if (reasoningEnabled.value) {
        if (separated.reasoning) {
          currentReasoningContent.value = separated.reasoning;
        }
        currentStreamContent.value = separated.content;
      }
      else {
        currentStreamContent.value = separated.content;
      }
    }

    let finalContent = currentStreamContent.value;
    if (!finalContent.trim()) {
      if (finishReason === 'length') {
        finalContent = `⚠️ ${t('aiChat.tokenLimitReached')}`;
      }
      else if (currentReasoningContent.value && reasoningEnabled.value) {
        finalContent = `⚠️ ${t('aiChat.noContentGenerated')}`;
      }
    }
    appendMessage(data.value, sessionId, {
      role: 'assistant',
      content: finalContent,
      reasoning_content: reasoningEnabled.value ? currentReasoningContent.value || undefined : undefined,
      timestamp: Date.now(),
    });
    currentStreamContent.value = '';
    currentReasoningContent.value = '';
    isStreaming.value = false;
    currentAbort = null;
    scrollToBottom(true);
  }

  /** 发送消息 */
  async function sendMessage() {
    const text = inputText.value.trim();
    if (!text || isStreaming.value || !aiConfig.value?.enabled)
      return;

    let session = getActiveSession(data.value);
    if (!session) {
      session = newSession(data.value);
    }
    const sessionId = session.id;
    activeStreamSession = sessionId;
    const seq = ++streamSeq;

    appendMessage(data.value, sessionId, { role: 'user', content: text, timestamp: Date.now() });
    inputText.value = '';
    followScroll.value = true;
    followReasoningScroll.value = true;
    isStreaming.value = true;
    currentStreamContent.value = '';
    currentReasoningContent.value = '';

    const modelToSend = resolveModelToSend();

    try {
      const chatMessages = (getSession(data.value, sessionId)?.messages ?? []).map(m => ({
        role: m.role,
        content: m.content,
      }));

      const abortable = fasty.ai.chatStream({ messages: chatMessages, model: modelToSend }, (chunk: AiStreamChunk) => {
        if (seq !== streamSeq || !isStreaming.value)
          return;
        if (chunk.type === 'delta') {
          if (chunk.content)
            currentStreamContent.value += chunk.content;
          if (reasoningEnabled.value && chunk.reasoning_content) {
            currentReasoningContent.value += chunk.reasoning_content;
          }
          handleDeltaChunk();
        }
        else if (chunk.type === 'done') {
          finalizeStreamMessage(sessionId, chunk.finish_reason);
        }
        else if (chunk.type === 'error') {
          const errContent = currentStreamContent.value
            ? `${currentStreamContent.value}\n\n⚠️ ${chunk.error}`
            : `⚠️ ${chunk.error || t('aiChat.streamError')}`;
          appendMessage(data.value, sessionId, {
            role: 'assistant',
            content: errContent,
            reasoning_content: currentReasoningContent.value || undefined,
            timestamp: Date.now(),
          });
          currentStreamContent.value = '';
          currentReasoningContent.value = '';
          isStreaming.value = false;
          currentAbort = null;
          scrollToBottom(true);
        }
      });
      currentAbort = abortable.abort.bind(abortable);
      await abortable;
      if (seq === streamSeq && isStreaming.value)
        finalizeStreamMessage(sessionId);
    }
    catch (e: unknown) {
      if (seq !== streamSeq || !isStreaming.value)
        return;
      logger.error('ai-chat', 'AI 流式对话失败', e);
      appendMessage(data.value, sessionId, {
        role: 'assistant',
        content: `⚠️ ${t('aiChat.streamError')}`,
        timestamp: Date.now(),
      });
      isStreaming.value = false;
      currentAbort = null;
      scrollToBottom(true);
    }
  }

  /** 停止生成 */
  function stopGeneration() {
    streamSeq++;
    const abort = currentAbort;
    if (activeStreamSession && isStreaming.value && (currentStreamContent.value || currentReasoningContent.value))
      finalizeStreamMessage(activeStreamSession);
    isStreaming.value = false;
    currentAbort = null;
    abort?.();
  }

  /** 重新生成最后一条回复 */
  function regenerate() {
    const session = getActiveSession(data.value);
    if (!session || isStreaming.value || session.messages.length === 0)
      return;
    popLastAssistant(data.value, session.id);
    const last = session.messages[session.messages.length - 1];
    if (last && last.role === 'user') {
      session.messages.pop();
      inputText.value = last.content;
      void sendMessage();
    }
  }

  /** 组件卸载时中止流 */
  function cleanup() {
    stopGeneration();
  }

  return {
    currentStreamContent,
    currentReasoningContent,
    sendMessage,
    stopGeneration,
    regenerate,
    cleanup,
  };
}
