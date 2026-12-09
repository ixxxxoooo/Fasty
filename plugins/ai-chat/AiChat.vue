<!-- @author ixxxxoooo -->
<!-- AI 助手 — 流式对话（Markdown 实时渲染 + 思考过程自动滚动）、会话历史、AI 绘画 -->
<script setup lang="ts">
import { Settings2, X } from 'lucide-vue-next';
import AiChatInputBar from './components/AiChatInputBar.vue';
import AiChatMessageList from './components/AiChatMessageList.vue';
import AiChatSidebar from './components/AiChatSidebar.vue';
import AiDrawPanel from './components/AiDrawPanel.vue';
import { useAiChatController } from './composables/useAiChatController';

const {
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
} = useAiChatController();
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
  font-size: var(--text-sm);
  border-bottom: 0.5px solid var(--color-separator);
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
