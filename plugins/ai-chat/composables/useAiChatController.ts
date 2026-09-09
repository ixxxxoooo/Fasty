// @author ixxxxoooo
// AI 助手主控制器 — 配置加载、会话管理、生命周期

import type { ComposerTranslation } from 'vue-i18n';
import type { AiChatData, AiChatMessage, AiDrawRecord } from '../aiChatStore';
import { invoke } from '@tauri-apps/api/core';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { STORAGE_SAVE_DEBOUNCE_MS } from '@/utils/constants';
import { logger } from '@/utils/logger';
import {
  createEmptyData,
  deleteSession,
  getActiveSession,
  newSession,
  removeDrawRecord,
  switchSession,
} from '../aiChatStore';
import { useAiChatScroll } from './useAiChatScroll';
import { useAiChatStream } from './useAiChatStream';

export function useAiChatController() {
  const { t } = useI18n();
  // eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
  const pluginData = inject<Record<string, any>>('pluginData', {});

  const activeTab = ref<'chat' | 'draw'>('chat');
  const data = ref<AiChatData>(createEmptyData());
  const inputText = ref('');
  const showModelPicker = ref(false);
  const copiedIdx = ref<number | null>(null);
  const configHintVisible = ref(true);
  const selectedImageId = ref<string | null>(null);

  const models = ref<Array<{ id: string, name: string, provider: string }>>([]);
  const selectedModel = ref('');
  const reasoningEnabled = ref(false);
  const aiConfig = ref<{ enabled: boolean, provider: string, model: string, has_api_key: boolean } | null>(null);
  const isStreaming = ref(false);

  const activeSession = computed(() => getActiveSession(data.value));
  const messages = computed<AiChatMessage[]>(() => activeSession.value?.messages ?? []);

  const currentModelName = computed(() => {
    if (selectedModel.value) {
      const m = models.value.find(m => m.id === selectedModel.value);
      return m?.name || selectedModel.value;
    }
    return aiConfig.value?.model || 'Default';
  });

  const configHint = computed(() => {
    if (!aiConfig.value?.enabled)
      return t('aiChat.notEnabled');
    if (!aiConfig.value?.has_api_key && aiConfig.value?.provider !== 'ollama')
      return t('aiChat.noApiKey');
    return '';
  });

  const canSend = computed(() => {
    return inputText.value.trim().length > 0 && !isStreaming.value && !!aiConfig.value?.enabled;
  });

  const {
    chatContainer,
    streamingReasoningEl,
    followScroll,
    followReasoningScroll,
    handleReasoningScroll,
    scrollToBottom,
    handleScroll,
    jumpToBottom,
  } = useAiChatScroll(isStreaming);

  const {
    currentStreamContent,
    currentReasoningContent,
    sendMessage,
    stopGeneration,
    regenerate,
    cleanup: cleanupStream,
  } = useAiChatStream({
    data,
    inputText,
    selectedModel,
    reasoningEnabled,
    aiConfig,
    isStreaming,
    followScroll,
    followReasoningScroll,
    scrollToBottom,
    t: t as ComposerTranslation,
  });

  function toggleReasoning() {
    reasoningEnabled.value = !reasoningEnabled.value;
    if (reasoningEnabled.value) {
      if (!selectedModel.value || selectedModel.value === 'deepseek-chat') {
        if (aiConfig.value?.provider === 'deepseek') {
          selectedModel.value = 'deepseek-v4-pro';
        }
      }
    }
    else if (selectedModel.value === 'deepseek-v4-pro' || selectedModel.value === 'deepseek-reasoner') {
      if (aiConfig.value?.provider === 'deepseek') {
        selectedModel.value = 'deepseek-chat';
      }
    }
  }

  async function loadConfig() {
    try {
      const config = await fasty.ai.getConfig();
      aiConfig.value = config as typeof aiConfig.value;
      try {
        const globalReasoning = await invoke<string | null>('get_setting', { key: 'ai_reasoning_enabled' });
        if (globalReasoning !== null && globalReasoning !== undefined) {
          reasoningEnabled.value = globalReasoning !== 'false';
        }
      }
      catch (e) {
        logger.warn('ai-chat', '读取深度思考全局设置失败', e);
      }
    }
    catch (e) {
      logger.error('ai-chat', '加载 AI 配置失败', e);
    }
  }

  async function loadModels() {
    try {
      const list = await fasty.ai.getModels();
      models.value = (list as Array<{ id: string, name: string, provider: string }>) || [];
    }
    catch (e) {
      logger.error('ai-chat', '加载模型列表失败', e);
    }
  }

  function restoreData() {
    const saved = pluginData?.data;
    if (saved && typeof saved === 'object' && Array.isArray(saved.sessions)) {
      data.value = saved as AiChatData;
    }
    else {
      data.value = createEmptyData();
    }
  }

  async function copyMessage(idx: number) {
    const msg = messages.value[idx];
    if (!msg)
      return;
    try {
      await fasty.clipboard.write(msg.content);
      copiedIdx.value = idx;
      setTimeout(() => {
        copiedIdx.value = null;
      }, 1500);
    }
    catch (e: unknown) {
      logger.warn('ai-chat', '复制消息失败', e);
    }
  }

  function selectModel(modelId: string) {
    selectedModel.value = modelId;
    showModelPicker.value = false;
  }

  function handleNewChat() {
    if (isStreaming.value)
      return;
    newSession(data.value);
    followScroll.value = true;
  }

  function handleSwitchSession(id: string) {
    if (isStreaming.value)
      return;
    switchSession(data.value, id);
    followScroll.value = true;
    nextTick(() => scrollToBottom(true));
  }

  function handleDeleteSession(id: string, e: Event) {
    e.stopPropagation();
    if (isStreaming.value)
      return;
    if (!window.confirm(t('aiChat.confirmDelete')))
      return;
    deleteSession(data.value, id);
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  }

  function autoResize(e: Event) {
    const el = e.target as HTMLTextAreaElement;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }

  function bindChatContainer(el: HTMLDivElement | null) {
    chatContainer.value = el;
  }

  function bindStreamingReasoningEl(el: HTMLDivElement | null) {
    streamingReasoningEl.value = el;
  }

  async function handleSidebarDeleteImage(record: AiDrawRecord, e?: Event) {
    e?.stopPropagation();
    removeDrawRecord(data.value, record.id);
    if (selectedImageId.value === record.id) {
      selectedImageId.value = data.value.drawRecords[0]?.id ?? null;
    }
    try {
      await fasty.fs.delete(record.path);
    }
    catch (e: unknown) {
      logger.debug('ai-chat', '删除绘画文件失败（文件可能已不存在）', e);
    }
  }

  /** 同步深度思考模型选择（设置变更时调用） */
  function syncReasoningModelOnSettingChange() {
    if (!reasoningEnabled.value) {
      if (selectedModel.value === 'deepseek-v4-pro' || selectedModel.value === 'deepseek-reasoner') {
        if (aiConfig.value?.provider === 'deepseek') {
          selectedModel.value = 'deepseek-chat';
        }
      }
    }
  }

  const unlisteners: (() => void)[] = [];

  onMounted(async () => {
    await loadConfig();
    restoreData();
    await nextTick();
    scrollToBottom(true);
    if (aiConfig.value?.enabled) {
      void loadModels();
    }

    try {
      const { listen } = await import('@tauri-apps/api/event');
      const unlisten = await listen<{ key: string, value: string }>('setting-changed', (event) => {
        if (event.payload.key === 'ai_reasoning_enabled') {
          reasoningEnabled.value = event.payload.value !== 'false';
          syncReasoningModelOnSettingChange();
        }
        else if (
          event.payload.key === 'ai_model'
          || event.payload.key === 'ai_provider'
          || event.payload.key === 'ai_enabled'
          || event.payload.key === 'ai_base_url'
        ) {
          void loadConfig();
          void loadModels();
        }
      });
      unlisteners.push(unlisten);
    }
    catch (e) {
      logger.warn('ai-chat', '监听设置变更事件失败', e);
    }
  });

  let dataSaveTimer: ReturnType<typeof setTimeout> | undefined;
  watch(
    data,
    (v) => {
      clearTimeout(dataSaveTimer);
      dataSaveTimer = setTimeout(() => {
        if (pluginData)
          pluginData.data = v;
      }, STORAGE_SAVE_DEBOUNCE_MS);
    },
    { deep: true },
  );

  onUnmounted(() => {
    clearTimeout(dataSaveTimer);
    unlisteners.forEach(fn => fn());
    cleanupStream();
  });

  return {
    activeTab,
    data,
    inputText,
    showModelPicker,
    copiedIdx,
    configHintVisible,
    selectedImageId,
    models,
    selectedModel,
    reasoningEnabled,
    aiConfig,
    isStreaming,
    activeSession,
    messages,
    currentModelName,
    configHint,
    canSend,
    currentStreamContent,
    currentReasoningContent,
    followScroll,
    toggleReasoning,
    copyMessage,
    selectModel,
    handleNewChat,
    handleSwitchSession,
    handleDeleteSession,
    handleKeydown,
    autoResize,
    bindChatContainer,
    bindStreamingReasoningEl,
    handleSidebarDeleteImage,
    handleScroll,
    handleReasoningScroll,
    jumpToBottom,
    sendMessage,
    stopGeneration,
    regenerate,
  };
}
