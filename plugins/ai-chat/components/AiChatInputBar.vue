<!-- @author ixxxxoooo -->
<!-- AI 助手 — 底部输入区（模型选择 + 深度思考 + 发送/停止） -->
<script setup lang="ts">
import type { AiChatMessage, AiChatSession } from '../aiChatStore';
import { Bot, Brain, ChevronDown, RefreshCw, Send, StopCircle } from 'lucide-vue-next';

defineProps<{
  inputText: string
  isStreaming: boolean
  canSend: boolean
  aiEnabled: boolean
  reasoningEnabled: boolean
  showModelPicker: boolean
  currentModelName: string
  models: Array<{ id: string, name: string, provider: string }>
  selectedModel: string
  activeSession: AiChatSession | null
  messages: AiChatMessage[]
}>();

const emit = defineEmits<{
  'update:inputText': [value: string]
  'update:showModelPicker': [value: boolean]
  'toggleReasoning': []
  'selectModel': [modelId: string]
  'send': []
  'stop': []
  'regenerate': []
  'keydown': [e: KeyboardEvent]
  'input': [e: Event]
}>();
</script>

<template>
  <div class="chat-input-area">
    <div class="ai-input-card">
      <textarea
        :value="inputText"
        class="chat-input"
        :placeholder="$t('aiChat.inputPlaceholder')"
        rows="1"
        :disabled="!aiEnabled"
        @keydown="emit('keydown', $event)"
        @input="
          emit('input', $event);
          emit('update:inputText', ($event.target as HTMLTextAreaElement).value);
        "
      />

      <div class="input-card-toolbar">
        <div class="toolbar-left">
          <button
            type="button"
            class="tool-pill reasoning-pill"
            :class="{ active: reasoningEnabled }"
            :title="reasoningEnabled ? $t('aiChat.reasoningOn') : $t('aiChat.reasoningOff')"
            @click="emit('toggleReasoning')"
          >
            <Brain :size="13" class="pill-icon" />
            <span class="pill-text">{{ $t('aiChat.reasoningMode') }}</span>
          </button>

          <div class="model-picker-pill-wrap">
            <button
              type="button"
              class="tool-pill model-pill"
              :title="$t('aiChat.switchModel')"
              @click="emit('update:showModelPicker', !showModelPicker)"
            >
              <Bot :size="12" class="pill-icon" />
              <span class="pill-text">{{ currentModelName }}</span>
              <ChevronDown :size="10" />
            </button>

            <div v-if="showModelPicker" class="model-dropdown model-dropdown-up">
              <button
                v-for="m in models"
                :key="m.id"
                class="model-option"
                :class="[{ active: selectedModel === m.id }]"
                @click="emit('selectModel', m.id)"
              >
                <span class="model-option-name">{{ m.name }}</span>
                <span class="model-option-provider">{{ m.provider }}</span>
              </button>
              <button class="model-option" :class="[{ active: !selectedModel }]" @click="emit('selectModel', '')">
                <span class="model-option-name">{{ $t('aiChat.defaultModel') }}</span>
                <span class="model-option-provider">{{ $t('aiChat.fromSettings') }}</span>
              </button>
            </div>
          </div>

          <button
            v-if="activeSession && !isStreaming && messages.length > 0"
            type="button"
            class="tool-pill regen-pill"
            :title="$t('aiChat.regenerate')"
            @click="emit('regenerate')"
          >
            <RefreshCw :size="11" class="pill-icon" />
            <span class="pill-text">{{ $t('aiChat.regenerate') }}</span>
          </button>
        </div>

        <div class="toolbar-right">
          <span class="shortcut-tip">{{ $t('aiChat.shortcutHint') }}</span>
          <button v-if="isStreaming" class="stop-btn" :title="$t('aiChat.stop')" @click="emit('stop')">
            <StopCircle :size="15" />
          </button>
          <button v-else class="send-btn" :disabled="!canSend" :title="$t('aiChat.send')" @click="emit('send')">
            <Send :size="14" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './AiChatInputBar.css';
</style>
