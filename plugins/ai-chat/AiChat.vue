<!-- @author ixxxxoooo -->
<!-- AI 助手 — 流式对话、多模型切换、对话历史 -->
<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty, type AiStreamChunk } from '@/services/fasty-api';
import {
  Bot, Send, Trash2, RefreshCw, Copy, Check, ChevronDown,
  StopCircle, Settings2, Loader2, User, Sparkles,
} from 'lucide-vue-next';

const { t } = useI18n();

// ─── 状态 ───

interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
  reasoning_content?: string;
  timestamp: number;
}

const messages = ref<Message[]>([]);
const inputText = ref('');
const isStreaming = ref(false);
const currentStreamContent = ref('');
const currentReasoningContent = ref('');
const showModelPicker = ref(false);
const copiedIdx = ref<number | null>(null);
const showSettings = ref(false);

/** 可用模型列表 */
const models = ref<Array<{ id: string; name: string; provider: string }>>([]);
const selectedModel = ref('');

/** AI 配置状态 */
const aiConfig = ref<{
  enabled: boolean;
  provider: string;
  model: string;
  has_api_key: boolean;
} | null>(null);

/** 滚动容器引用 */
const chatContainer = ref<HTMLDivElement | null>(null);

/** 当前活跃的 abort 函数 */
let currentAbort: (() => void) | null = null;

/** 历史存储 key */
const HISTORY_KEY = 'ai_chat_history';

// ─── 计算属性 ───

/** 当前显示的模型名 */
const currentModelName = computed(() => {
  if (selectedModel.value) {
    const m = models.value.find(m => m.id === selectedModel.value);
    return m?.name || selectedModel.value;
  }
  return aiConfig.value?.model || 'Default';
});

/** 是否可以发送 */
const canSend = computed(() => {
  return inputText.value.trim().length > 0 && !isStreaming.value && aiConfig.value?.enabled;
});

/** 配置提示 */
const configHint = computed(() => {
  if (!aiConfig.value?.enabled) return t('aiChat.notEnabled');
  if (!aiConfig.value?.has_api_key && aiConfig.value?.provider !== 'ollama') return t('aiChat.noApiKey');
  return '';
});

// ─── 方法 ───

/** 滚动到底部 */
function scrollToBottom() {
  nextTick(() => {
    if (chatContainer.value) {
      chatContainer.value.scrollTop = chatContainer.value.scrollHeight;
    }
  });
}

/** 加载 AI 配置 */
async function loadConfig() {
  try {
    const config = await fasty.ai.getConfig();
    aiConfig.value = config as any;
  } catch (e) {
    console.error('加载 AI 配置失败:', e);
  }
}

/** 加载模型列表 */
async function loadModels() {
  try {
    const list = await fasty.ai.getModels();
    models.value = list as any[] || [];
  } catch (e) {
    console.error('加载模型列表失败:', e);
  }
}

/** 加载历史记录 */
async function loadHistory() {
  try {
    const data = await fasty.db.get(HISTORY_KEY);
    if (data && typeof data === 'object' && (data as any).value) {
      messages.value = JSON.parse((data as any).value);
    }
  } catch {
    // 无历史记录
  }
}

/** 保存历史记录 */
async function saveHistory() {
  try {
    // 只保留最近 50 条消息
    const toSave = messages.value.slice(-50);
    await fasty.db.put(HISTORY_KEY, JSON.stringify(toSave));
  } catch (e) {
    console.error('保存对话历史失败:', e);
  }
}

/** 发送消息 */
async function sendMessage() {
  const text = inputText.value.trim();
  if (!text || isStreaming.value) return;

  // 添加用户消息
  messages.value.push({
    role: 'user',
    content: text,
    timestamp: Date.now(),
  });
  inputText.value = '';
  scrollToBottom();

  // 开始流式生成
  isStreaming.value = true;
  currentStreamContent.value = '';
  currentReasoningContent.value = '';

  try {
    // 构建消息（包含历史上下文）
    const chatMessages = messages.value.map(m => ({
      role: m.role,
      content: m.content,
    }));

    const abortable = fasty.ai.chatStream(
      {
        messages: chatMessages,
        model: selectedModel.value || undefined,
      },
      (chunk: AiStreamChunk) => {
        if (chunk.type === 'delta') {
          if (chunk.content) {
            currentStreamContent.value += chunk.content;
          }
          if (chunk.reasoning_content) {
            currentReasoningContent.value += chunk.reasoning_content;
          }
          scrollToBottom();
        } else if (chunk.type === 'done') {
          // 完成：将流式内容添加为消息
          messages.value.push({
            role: 'assistant',
            content: currentStreamContent.value,
            reasoning_content: currentReasoningContent.value || undefined,
            timestamp: Date.now(),
          });
          currentStreamContent.value = '';
          currentReasoningContent.value = '';
          isStreaming.value = false;
          currentAbort = null;
          void saveHistory();
          scrollToBottom();
        } else if (chunk.type === 'error') {
          if (currentStreamContent.value) {
            messages.value.push({
              role: 'assistant',
              content: currentStreamContent.value + `\n\n⚠️ ${chunk.error}`,
              timestamp: Date.now(),
            });
          } else {
            messages.value.push({
              role: 'assistant',
              content: `⚠️ ${chunk.error || t('aiChat.streamError')}`,
              timestamp: Date.now(),
            });
          }
          currentStreamContent.value = '';
          currentReasoningContent.value = '';
          isStreaming.value = false;
          currentAbort = null;
          scrollToBottom();
        }
      },
    );

    currentAbort = abortable.abort.bind(abortable);
  } catch (e) {
    messages.value.push({
      role: 'assistant',
      content: `⚠️ ${e instanceof Error ? e.message : String(e)}`,
      timestamp: Date.now(),
    });
    isStreaming.value = false;
    currentAbort = null;
    scrollToBottom();
  }
}

/** 停止生成 */
function stopGeneration() {
  if (currentAbort) {
    currentAbort();
    currentAbort = null;
  }
}

/** 清空对话 */
async function clearChat() {
  messages.value = [];
  currentStreamContent.value = '';
  currentReasoningContent.value = '';
  if (currentAbort) {
    currentAbort();
    currentAbort = null;
  }
  isStreaming.value = false;
  await fasty.db.remove(HISTORY_KEY);
}

/** 重新生成 */
function regenerate() {
  if (messages.value.length === 0) return;
  // 移除最后一条 assistant 消息
  if (messages.value[messages.value.length - 1].role === 'assistant') {
    messages.value.pop();
  }
  // 用最后一条 user 消息重新发送
  if (messages.value.length > 0 && messages.value[messages.value.length - 1].role === 'user') {
    const lastMsg = messages.value[messages.value.length - 1].content;
    messages.value.pop();
    inputText.value = lastMsg;
    void sendMessage();
  }
}

/** 复制消息内容 */
async function copyMessage(idx: number) {
  const msg = messages.value[idx];
  if (!msg) return;
  try {
    await fasty.clipboard.write(msg.content);
    copiedIdx.value = idx;
    setTimeout(() => { copiedIdx.value = null; }, 2000);
  } catch {
    // 忽略
  }
}

/** 选择模型 */
function selectModel(modelId: string) {
  selectedModel.value = modelId;
  showModelPicker.value = false;
}

/** Enter 发送，Shift+Enter 换行 */
function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    void sendMessage();
  }
}

// ─── 生命周期 ───

onMounted(async () => {
  await loadConfig();
  await loadHistory();
  scrollToBottom();
  // 延迟加载模型列表
  if (aiConfig.value?.enabled) {
    void loadModels();
  }
});

onUnmounted(() => {
  if (currentAbort) {
    currentAbort();
  }
});
</script>

<template>
  <div class="ai-chat">
    <!-- 顶栏 -->
    <header class="chat-header">
      <div class="header-left">
        <Bot :size="18" class="header-icon" />
        <span class="header-title">{{ $t('aiChat.title') }}</span>
      </div>
      <div class="header-right">
        <!-- 模型选择 -->
        <div class="model-picker-wrap">
          <button
            class="model-btn"
            @click="showModelPicker = !showModelPicker"
            :title="$t('aiChat.switchModel')"
          >
            <Sparkles :size="13" />
            <span class="model-name">{{ currentModelName }}</span>
            <ChevronDown :size="12" />
          </button>
          <div v-if="showModelPicker" class="model-dropdown">
            <div
              v-for="m in models"
              :key="m.id"
              :class="['model-option', { active: selectedModel === m.id }]"
              @click="selectModel(m.id)"
            >
              <span class="model-option-name">{{ m.name }}</span>
              <span class="model-option-provider">{{ m.provider }}</span>
            </div>
            <div
              :class="['model-option', { active: !selectedModel }]"
              @click="selectModel('')"
            >
              <span class="model-option-name">{{ $t('aiChat.defaultModel') }}</span>
              <span class="model-option-provider">{{ $t('aiChat.fromSettings') }}</span>
            </div>
          </div>
        </div>
        <button class="icon-btn" @click="clearChat" :title="$t('aiChat.clearChat')">
          <Trash2 :size="14" />
        </button>
      </div>
    </header>

    <!-- 配置提示 -->
    <div v-if="configHint" class="config-hint">
      <Settings2 :size="14" />
      <span>{{ configHint }}</span>
    </div>

    <!-- 消息列表 -->
    <div ref="chatContainer" class="chat-messages">
      <div v-if="messages.length === 0 && !isStreaming" class="empty-state">
        <Bot :size="40" class="empty-icon" />
        <p class="empty-text">{{ $t('aiChat.emptyHint') }}</p>
        <p class="empty-sub">{{ $t('aiChat.emptySubHint') }}</p>
      </div>

      <div
        v-for="(msg, idx) in messages"
        :key="idx"
        :class="['message', msg.role]"
      >
        <div class="message-avatar">
          <User v-if="msg.role === 'user'" :size="14" />
          <Bot v-else :size="14" />
        </div>
        <div class="message-body">
          <!-- 思维链 -->
          <details v-if="msg.reasoning_content" class="reasoning-block">
            <summary class="reasoning-summary">{{ $t('aiChat.thinking') }}</summary>
            <div class="reasoning-content">{{ msg.reasoning_content }}</div>
          </details>
          <!-- 正文 -->
          <div class="message-content" v-text="msg.content" />
          <!-- 操作按钮 -->
          <div class="message-actions">
            <button
              v-if="msg.role === 'assistant'"
              class="msg-action-btn"
              @click="copyMessage(idx)"
              :title="$t('common.copy')"
            >
              <Check v-if="copiedIdx === idx" :size="12" class="copied-icon" />
              <Copy v-else :size="12" />
            </button>
          </div>
        </div>
      </div>

      <!-- 流式输出中 -->
      <div v-if="isStreaming" class="message assistant streaming">
        <div class="message-avatar">
          <Bot :size="14" />
        </div>
        <div class="message-body">
          <details v-if="currentReasoningContent" class="reasoning-block" open>
            <summary class="reasoning-summary">{{ $t('aiChat.thinking') }}</summary>
            <div class="reasoning-content">{{ currentReasoningContent }}</div>
          </details>
          <div class="message-content">
            {{ currentStreamContent }}<span class="cursor-blink">▊</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 输入区 -->
    <div class="chat-input-area">
      <div class="input-wrap">
        <textarea
          v-model="inputText"
          class="chat-input"
          :placeholder="$t('aiChat.inputPlaceholder')"
          rows="1"
          @keydown="handleKeydown"
          :disabled="!aiConfig?.enabled"
        />
        <div class="input-actions">
          <button
            v-if="isStreaming"
            class="stop-btn"
            @click="stopGeneration"
            :title="$t('aiChat.stop')"
          >
            <StopCircle :size="16" />
          </button>
          <button
            v-else
            class="send-btn"
            :disabled="!canSend"
            @click="sendMessage"
            :title="$t('aiChat.send')"
          >
            <Send :size="16" />
          </button>
        </div>
      </div>
      <div class="input-hint">
        <span v-if="messages.length > 0 && !isStreaming">
          <button class="regen-btn" @click="regenerate">
            <RefreshCw :size="11" /> {{ $t('aiChat.regenerate') }}
          </button>
        </span>
        <span class="shortcut-hint">{{ $t('aiChat.shortcutHint') }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ai-chat {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--color-bg-primary);
}

/* ─── 顶栏 ─── */
.chat-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.header-left {
  display: flex;
  align-items: center;
  gap: 8px;
}
.header-icon { color: var(--color-accent); }
.header-title {
  font-size: 14px;
  font-weight: 600;
}
.header-right {
  display: flex;
  align-items: center;
  gap: 4px;
}
.icon-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.icon-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

/* ─── 模型选择 ─── */
.model-picker-wrap {
  position: relative;
}
.model-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.1s;
}
.model-btn:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.model-name {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.model-dropdown {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 4px;
  min-width: 200px;
  max-height: 240px;
  overflow-y: auto;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: 0 4px 12px rgba(0,0,0,0.12);
  z-index: 100;
}
.model-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  cursor: pointer;
  transition: background 0.1s;
}
.model-option:hover {
  background: var(--color-bg-tertiary);
}
.model-option.active {
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
}
.model-option-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-primary);
}
.model-option-provider {
  font-size: 10px;
  color: var(--color-text-tertiary);
}

/* ─── 配置提示 ─── */
.config-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  background: color-mix(in srgb, var(--color-warning) 10%, var(--color-bg-primary));
  color: var(--color-warning);
  font-size: 12px;
  border-bottom: 1px solid var(--color-border-light);
}

/* ─── 消息列表 ─── */
.chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  gap: 8px;
  padding: 40px 20px;
}
.empty-icon {
  color: var(--color-text-tertiary);
  opacity: 0.4;
}
.empty-text {
  font-size: 15px;
  font-weight: 500;
  color: var(--color-text-secondary);
}
.empty-sub {
  font-size: 12px;
  color: var(--color-text-tertiary);
}

/* ─── 消息气泡 ─── */
.message {
  display: flex;
  gap: 10px;
  max-width: 100%;
}
.message.user {
  flex-direction: row-reverse;
}
.message-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.message.user .message-avatar {
  background: var(--color-accent);
  color: #fff;
}
.message.assistant .message-avatar {
  background: var(--color-bg-tertiary);
  color: var(--color-accent);
}
.message-body {
  max-width: 80%;
  min-width: 0;
}
.message-content {
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.message.user .message-content {
  background: var(--color-accent);
  color: #fff;
  border-bottom-right-radius: 4px;
}
.message.assistant .message-content {
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  border-bottom-left-radius: 4px;
}

/* ─── 思维链 ─── */
.reasoning-block {
  margin-bottom: 6px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.reasoning-summary {
  padding: 6px 10px;
  font-size: 11px;
  color: var(--color-text-tertiary);
  cursor: pointer;
  user-select: none;
  background: var(--color-bg-tertiary);
}
.reasoning-content {
  padding: 8px 10px;
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.5;
  white-space: pre-wrap;
  max-height: 200px;
  overflow-y: auto;
}

/* ─── 操作按钮 ─── */
.message-actions {
  display: flex;
  gap: 4px;
  margin-top: 4px;
  opacity: 0;
  transition: opacity 0.15s;
}
.message:hover .message-actions {
  opacity: 1;
}
.msg-action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: var(--color-bg-tertiary);
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.msg-action-btn:hover {
  color: var(--color-accent);
}
.copied-icon {
  color: var(--color-success);
}

/* ─── 流式光标 ─── */
.cursor-blink {
  animation: blink 0.8s step-end infinite;
  color: var(--color-accent);
}
@keyframes blink {
  50% { opacity: 0; }
}

/* ─── 输入区 ─── */
.chat-input-area {
  padding: 10px 12px;
  border-top: 1px solid var(--color-border-light);
  flex-shrink: 0;
}
.input-wrap {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: 12px;
  background: var(--color-bg-secondary);
  transition: border-color 0.15s;
}
.input-wrap:focus-within {
  border-color: var(--color-accent);
}
.chat-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  color: var(--color-text-primary);
  font-size: 13px;
  line-height: 1.5;
  resize: none;
  max-height: 120px;
  min-height: 20px;
  font-family: inherit;
}
.chat-input::placeholder {
  color: var(--color-text-tertiary);
}
.chat-input:disabled {
  opacity: 0.5;
}
.input-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}
.send-btn, .stop-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  transition: all 0.1s;
}
.send-btn {
  background: var(--color-accent);
  color: #fff;
}
.send-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.send-btn:not(:disabled):hover {
  filter: brightness(1.1);
}
.stop-btn {
  background: var(--color-error, #ef4444);
  color: #fff;
}
.stop-btn:hover {
  filter: brightness(1.1);
}

/* ─── 输入提示 ─── */
.input-hint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 4px 0;
}
.shortcut-hint {
  font-size: 10px;
  color: var(--color-text-tertiary);
}
.regen-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 10px;
  cursor: pointer;
  border-radius: var(--radius-sm);
}
.regen-btn:hover {
  color: var(--color-accent);
  background: var(--color-bg-tertiary);
}
</style>
