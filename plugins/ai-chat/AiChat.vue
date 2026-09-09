<!-- @author ixxxxoooo -->
<!-- AI 助手 — 流式对话（Markdown 实时渲染 + 思考过程自动滚动）、会话历史、AI 绘画 -->
<script setup lang="ts">
import type { AiChatData, AiChatMessage, AiDrawRecord } from './aiChatStore';
import { invoke } from '@tauri-apps/api/core';
import { Settings2, X } from 'lucide-vue-next';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import {
  createEmptyData,
  deleteSession,
  getActiveSession,
  newSession,
  removeDrawRecord,
  switchSession,
} from './aiChatStore';
import AiChatInputBar from './components/AiChatInputBar.vue';
import AiChatMessageList from './components/AiChatMessageList.vue';
import AiChatSidebar from './components/AiChatSidebar.vue';
import AiDrawPanel from './components/AiDrawPanel.vue';
import { useAiChatScroll } from './composables/useAiChatScroll';
import { useAiChatStream } from './composables/useAiChatStream';

const { t } = useI18n();
// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器，字段由各插件自行定义
const pluginData = inject<Record<string, any>>('pluginData', {});

// ─── 状态 ───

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

// ─── 计算属性 ───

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

const isStreaming = ref(false);

const canSend = computed(() => {
  return inputText.value.trim().length > 0 && !isStreaming.value && !!aiConfig.value?.enabled;
});

// ─── Composables ───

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
  t,
});

// ─── 深度思考开关 ───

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

// ─── 数据加载 / 持久化 ───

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
    console.error('加载 AI 配置失败:', e);
  }
}

async function loadModels() {
  try {
    const list = await fasty.ai.getModels();
    models.value = (list as Array<{ id: string, name: string, provider: string }>) || [];
  }
  catch (e) {
    console.error('加载模型列表失败:', e);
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

// ─── 会话操作 ───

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
  catch {
    // 忽略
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

/** 侧边栏删除绘画缩略图 */
async function handleSidebarDeleteImage(record: AiDrawRecord, e?: Event) {
  e?.stopPropagation();
  removeDrawRecord(data.value, record.id);
  if (selectedImageId.value === record.id) {
    selectedImageId.value = data.value.drawRecords[0]?.id ?? null;
  }
  try {
    await fasty.fs.delete(record.path);
  }
  catch {
    // 文件可能已不存在，忽略
  }
}

// ─── 生命周期 ───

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
        if (!reasoningEnabled.value) {
          if (selectedModel.value === 'deepseek-v4-pro' || selectedModel.value === 'deepseek-reasoner') {
            if (aiConfig.value?.provider === 'deepseek') {
              selectedModel.value = 'deepseek-chat';
            }
          }
        }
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

watch(
  data,
  (v) => {
    if (pluginData)
      pluginData.data = v;
  },
  { deep: true },
);

onUnmounted(() => {
  unlisteners.forEach(fn => fn());
  cleanupStream();
});
</script>

<template>
  <div class="ai-chat">
    <div class="ai-chat-layout">
      <AiChatSidebar
        :data="data"
        :active-tab="activeTab"
        :active-session-id="data.activeSessionId"
        :selected-image-id="selectedImageId"
        :is-streaming="isStreaming"
        @update:active-tab="activeTab = $event"
        @update:selected-image-id="selectedImageId = $event"
        @new-chat="handleNewChat"
        @switch-session="handleSwitchSession"
        @delete-session="handleDeleteSession"
        @delete-image="handleSidebarDeleteImage"
      />

      <main class="ai-main">
        <div v-if="configHint && configHintVisible" class="config-hint">
          <Settings2 :size="13" />
          <span>{{ configHint }}</span>
          <button class="config-hint-close" @click="configHintVisible = false">
            <X :size="11" />
          </button>
        </div>

        <template v-if="activeTab === 'chat'">
          <AiChatMessageList
            :messages="messages"
            :is-streaming="isStreaming"
            :current-stream-content="currentStreamContent"
            :current-reasoning-content="currentReasoningContent"
            :copied-idx="copiedIdx"
            :follow-scroll="followScroll"
            :bind-chat-container="bindChatContainer"
            :bind-streaming-reasoning-el="bindStreamingReasoningEl"
            @scroll="handleScroll"
            @reasoning-scroll="handleReasoningScroll"
            @jump-to-bottom="jumpToBottom"
            @copy-message="copyMessage"
          />

          <AiChatInputBar
            v-model:input-text="inputText"
            v-model:show-model-picker="showModelPicker"
            :is-streaming="isStreaming"
            :can-send="canSend"
            :ai-enabled="!!aiConfig?.enabled"
            :reasoning-enabled="reasoningEnabled"
            :current-model-name="currentModelName"
            :models="models"
            :selected-model="selectedModel"
            :active-session="activeSession"
            :messages="messages"
            @toggle-reasoning="toggleReasoning"
            @select-model="selectModel"
            @send="sendMessage"
            @stop="stopGeneration"
            @regenerate="regenerate"
            @keydown="handleKeydown"
            @input="autoResize"
          />
        </template>

        <AiDrawPanel
          v-else
          v-model:selected-image-id="selectedImageId"
          :data="data"
          :ai-enabled="!!aiConfig?.enabled"
        />
      </main>
    </div>
  </div>
</template>

<style scoped>
.ai-chat {
  height: 100%;
  overflow: hidden;
  background: var(--color-bg-primary);
}

.ai-chat-layout {
  display: flex;
  height: 100%;
}

.ai-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  position: relative;
  background: var(--color-bg-primary);
}

.config-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  background: color-mix(in srgb, var(--color-warning) 10%, var(--color-bg-primary));
  color: var(--color-warning);
  font-size: 12px;
  border-bottom: 1px solid var(--color-border-light);
}

.config-hint-close {
  margin-left: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: none;
  background: transparent;
  color: var(--color-warning);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.config-hint-close:hover {
  background: color-mix(in srgb, var(--color-warning) 18%, transparent);
}
</style>
