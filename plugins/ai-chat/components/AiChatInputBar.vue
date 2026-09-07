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
                class="model-option" :class="[{ active: selectedModel === m.id }]"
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
.chat-input-area {
  padding: 10px 14px 12px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-primary);
  flex-shrink: 0;
}

.ai-input-card {
  display: flex;
  flex-direction: column;
  padding: 10px 12px 8px;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  background: var(--color-bg-secondary);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04);
  transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.ai-input-card:focus-within {
  border-color: var(--color-accent);
  background: var(--color-bg-primary);
  box-shadow:
    0 0 0 3px color-mix(in srgb, var(--color-accent) 15%, transparent),
    0 4px 16px rgba(0, 0, 0, 0.08);
}

.chat-input {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  color: var(--color-text-primary);
  font-size: 13px;
  line-height: 1.6;
  resize: none;
  max-height: 140px;
  min-height: 28px;
  padding: 0 2px 8px;
  font-family: inherit;
  box-sizing: border-box;
}

.chat-input::placeholder {
  color: var(--color-text-tertiary);
}

.chat-input:disabled {
  opacity: 0.5;
}

.input-card-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 6px;
  border-top: 1px solid color-mix(in srgb, var(--color-border-light) 60%, transparent);
  gap: 8px;
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.tool-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 20px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s;
  user-select: none;
}

.tool-pill:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
  border-color: var(--color-border);
}

.reasoning-pill.active {
  border-color: color-mix(in srgb, var(--color-accent) 60%, transparent);
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-accent) 15%, transparent),
    color-mix(in srgb, #9333ea 12%, transparent)
  );
  color: var(--color-accent);
  box-shadow: 0 1px 4px color-mix(in srgb, var(--color-accent) 20%, transparent);
  font-weight: 500;
}

.model-picker-pill-wrap {
  position: relative;
  display: inline-flex;
}

.model-pill {
  max-width: 140px;
}

.model-pill .pill-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.model-dropdown {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 4px;
  min-width: 210px;
  max-height: 240px;
  overflow-y: auto;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.22);
  z-index: 1000;
  padding: 4px;
}

.model-dropdown-up {
  top: auto !important;
  bottom: calc(100% + 8px) !important;
  left: 0 !important;
  right: auto !important;
  margin-top: 0 !important;
  animation: model-dropup-in 0.12s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes model-dropup-in {
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.97);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.model-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
  border-radius: var(--radius-sm);
  text-align: left;
}
.model-option:hover {
  background: var(--color-bg-tertiary);
}
.model-option.active {
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  color: var(--color-accent);
}
.model-option-name {
  font-size: 12px;
  font-weight: 500;
}
.model-option-provider {
  font-size: 10px;
  color: var(--color-text-tertiary);
}

.shortcut-tip {
  font-size: 10px;
  color: var(--color-text-tertiary);
}

.send-btn,
.stop-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  transition: all 0.15s;
}

.send-btn {
  background: var(--color-accent);
  color: #fff;
  box-shadow: 0 2px 6px color-mix(in srgb, var(--color-accent) 35%, transparent);
}

.send-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
  box-shadow: none;
}

.send-btn:not(:disabled):hover {
  filter: brightness(1.1);
  transform: translateY(-1px);
}

.stop-btn {
  background: var(--color-error);
  color: #fff;
}

.stop-btn:hover {
  filter: brightness(1.1);
}
</style>
