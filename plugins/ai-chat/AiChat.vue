<!-- @author ixxxxoooo -->
<!-- AI 助手 — 流式对话（Markdown 实时渲染 + 思考过程自动滚动）、会话历史、AI 绘画 -->
<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted, watch, inject } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty, type AiStreamChunk } from '@/services/fasty-api';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import MarkdownIt from 'markdown-it';
import {
  ArrowDown, Bot, Brain, Check, ChevronDown, Copy, FolderOpen, Image as ImageIcon,
  Loader2, MessageSquare, Palette, Plus, RefreshCw, Send, Settings2,
  Sparkles, StopCircle, Trash2, User, X,
} from 'lucide-vue-next';
import {
  type AiChatData, type AiChatMessage, type AiDrawRecord,
  createEmptyData, generateId, getActiveSession, getSession, newSession,
  switchSession, deleteSession, appendMessage, popLastAssistant,
  addDrawRecord, removeDrawRecord, sortedSessions, formatRelativeTime, truncateText,
} from './aiChatStore';

const { t } = useI18n();
const pluginData = inject<Record<string, any>>('pluginData', {});

// ─── Markdown 渲染 ───

const md = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true,
  breaks: true,
});

/** 渲染 Markdown 文本 */
function renderMarkdown(text: string): string {
  return text ? md.render(text) : '';
}

// ─── 状态 ───

/** 当前页签：chat 对话 / draw 绘画 */
const activeTab = ref<'chat' | 'draw'>('chat');

/** 持久化数据（会话 + 绘画记录），通过 pluginData 自动落盘 */
const data = ref<AiChatData>(createEmptyData());

const inputText = ref('');
const isStreaming = ref(false);
const currentStreamContent = ref('');
const currentReasoningContent = ref('');
const showModelPicker = ref(false);
const copiedIdx = ref<number | null>(null);
const configHintVisible = ref(true);

/** 模型列表 */
const models = ref<Array<{ id: string; name: string; provider: string }>>([]);
const selectedModel = ref('');

/** 是否开启深度思考模式 */
const reasoningEnabled = ref(false);

function toggleReasoning() {
  reasoningEnabled.value = !reasoningEnabled.value;
  if (reasoningEnabled.value) {
    if (!selectedModel.value || selectedModel.value === 'deepseek-chat') {
      if (aiConfig.value?.provider === 'deepseek') {
        selectedModel.value = 'deepseek-v4-pro';
      }
    }
  } else {
    if (selectedModel.value === 'deepseek-v4-pro' || selectedModel.value === 'deepseek-reasoner') {
      if (aiConfig.value?.provider === 'deepseek') {
        selectedModel.value = 'deepseek-chat';
      }
    }
  }
}

/** AI 配置状态 */
const aiConfig = ref<{ enabled: boolean; provider: string; model: string; has_api_key: boolean } | null>(null);

/** 滚动容器 */
const chatContainer = ref<HTMLDivElement | null>(null);
/** 流式思考区（用于跟随滚动） */
const streamingReasoningEl = ref<HTMLDivElement | null>(null);
/** 是否跟随流式输出自动滚动 */
const followScroll = ref(true);
/** 是否跟随思考区自动滚动 */
const followReasoningScroll = ref(true);

/** 活跃的 abort 函数 */
let currentAbort: (() => void) | null = null;

// ─── 绘画状态 ───

const drawInput = ref('');
const isGenerating = ref(false);
const drawError = ref('');
const selectedSize = ref('1024x1024');
const selectedImageId = ref<string | null>(null);
const copiedPromptId = ref<string | null>(null);

/** 绘画尺寸选项 */
const DRAW_SIZES = ['1024x1024', '1024x1792', '1792x1024'] as const;

// ─── 计算属性 ───

/** 当前活跃会话 */
const activeSession = computed(() => getActiveSession(data.value));

/** 当前会话消息 */
const messages = computed<AiChatMessage[]>(() => activeSession.value?.messages ?? []);

/** 会话列表（按活跃时间倒序） */
const sessions = computed(() => sortedSessions(data.value));

/** 当前会话标题 */
const sessionTitle = computed(() => {
  const s = activeSession.value;
  if (s) return s.title;
  return t('aiChat.appName');
});

/** 模型名称 */
const currentModelName = computed(() => {
  if (selectedModel.value) {
    const m = models.value.find((m) => m.id === selectedModel.value);
    return m?.name || selectedModel.value;
  }
  return aiConfig.value?.model || 'Default';
});

/** 是否可发送 */
const canSend = computed(() => {
  return inputText.value.trim().length > 0 && !isStreaming.value && aiConfig.value?.enabled;
});

/** 配置提示 */
const configHint = computed(() => {
  if (!aiConfig.value?.enabled) return t('aiChat.notEnabled');
  if (!aiConfig.value?.has_api_key && aiConfig.value?.provider !== 'ollama') return t('aiChat.noApiKey');
  return '';
});

/** 绘画记录 */
const drawRecords = computed<AiDrawRecord[]>(() => data.value.drawRecords);

/** 当前选中的绘画图片 */
const selectedImage = computed<AiDrawRecord | null>(() => {
  if (!selectedImageId.value) return null;
  return drawRecords.value.find((r) => r.id === selectedImageId.value) ?? null;
});

/** 本地文件转 asset URL（供 <img> 展示） */
function assetUrl(path: string): string {
  return convertFileSrc(path);
}

/** 消息 Markdown（仅 assistant 渲染） */
function messageHtml(content: string): string {
  return renderMarkdown(content);
}

/** 思考过程 Markdown */
function reasoningHtml(content: string): string {
  return renderMarkdown(content);
}

// ─── 滚动 ───

/** 判断滚动容器是否接近底部 */
function isNearBottom(): boolean {
  const el = chatContainer.value;
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight < 80;
}

/** 判断思考区是否接近底部 */
function isReasoningNearBottom(): boolean {
  const el = streamingReasoningEl.value;
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight < 30;
}

/** 思考区滚动处理（用户手动上翻 → 暂停思考区跟随） */
function handleReasoningScroll() {
  if (isStreaming.value) {
    followReasoningScroll.value = isReasoningNearBottom();
  }
}

/** 滚动到底部（force=true 无视跟随标记） */
function scrollToBottom(force = false) {
  if (!force && !followScroll.value && !followReasoningScroll.value) return;
  nextTick(() => {
    if (force || followScroll.value) {
      const el = chatContainer.value;
      if (el) el.scrollTop = el.scrollHeight;
    }
    // 流式思考区内层同步滚到底部，保证思考文字始终可见
    if (force || followReasoningScroll.value) {
      const r = streamingReasoningEl.value;
      if (r) r.scrollTop = r.scrollHeight;
    }
  });
}

/** 流式滚动过程中用户手动上翻 → 暂停跟随 */
function handleScroll() {
  if (isStreaming.value) {
    followScroll.value = isNearBottom();
  }
}

/** 点击“回到底部”按钮 */
function jumpToBottom() {
  followScroll.value = true;
  followReasoningScroll.value = true;
  scrollToBottom(true);
}

// ─── 数据加载 / 持久化 ───

/** 智能提取文本中的 <think> 思考内容 */
function separateThinkingAndContent(rawText: string): { content: string; reasoning: string } {
  const thinkStartTag = '<think>';
  const thinkEndTag = '</think>';

  const startIndex = rawText.indexOf(thinkStartTag);
  if (startIndex === -1) {
    return { content: rawText, reasoning: '' };
  }

  const endIndex = rawText.indexOf(thinkEndTag, startIndex);
  if (endIndex === -1) {
    const reasoning = rawText.slice(startIndex + thinkStartTag.length).trim();
    const content = rawText.slice(0, startIndex).trim();
    return { content, reasoning };
  } else {
    const reasoning = rawText.slice(startIndex + thinkStartTag.length, endIndex).trim();
    const content = (rawText.slice(0, startIndex) + rawText.slice(endIndex + thinkEndTag.length)).trim();
    return { content, reasoning };
  }
}

/** 加载 AI 配置 */
async function loadConfig() {
  try {
    const config = await fasty.ai.getConfig();
    aiConfig.value = config as any;
    try {
      const globalReasoning = await invoke<string | null>('get_setting', { key: 'ai_reasoning_enabled' });
      if (globalReasoning !== null && globalReasoning !== undefined) {
        reasoningEnabled.value = globalReasoning !== 'false';
      }
    } catch {}
  } catch (e) {
    console.error('加载 AI 配置失败:', e);
  }
}

/** 加载模型列表 */
async function loadModels() {
  try {
    const list = await fasty.ai.getModels();
    models.value = (list as any[]) || [];
  } catch (e) {
    console.error('加载模型列表失败:', e);
  }
}

/** 从 pluginData 恢复持久化数据 */
function restoreData() {
  const saved = pluginData?.data;
  if (saved && typeof saved === 'object' && Array.isArray(saved.sessions)) {
    data.value = saved as AiChatData;
  } else {
    data.value = createEmptyData();
  }
}

// ─── 对话 ───

/** 发送消息 */
async function sendMessage() {
  const text = inputText.value.trim();
  if (!text || isStreaming.value || !aiConfig.value?.enabled) return;

  // 无会话时自动新建
  let session = getActiveSession(data.value);
  if (!session) {
    session = newSession(data.value);
  }
  const sessionId = session.id;

  appendMessage(data.value, sessionId, { role: 'user', content: text, timestamp: Date.now() });
  inputText.value = '';
  followScroll.value = true;
  followReasoningScroll.value = true;
  isStreaming.value = true;
  currentStreamContent.value = '';
  currentReasoningContent.value = '';

  // 深度思考模型智能联动
  let modelToSend = selectedModel.value || undefined;
  if (reasoningEnabled.value) {
    if (!modelToSend && aiConfig.value?.provider === 'deepseek') {
      modelToSend = 'deepseek-v4-pro';
    } else if (modelToSend === 'deepseek-chat') {
      modelToSend = 'deepseek-v4-pro';
    }
  } else {
    // 关闭深度思考时：主动将思考模型平滑降级为常规/极速对话模型
    if (!modelToSend && aiConfig.value?.provider === 'deepseek') {
      modelToSend = 'deepseek-chat';
    } else if (modelToSend === 'deepseek-reasoner' || modelToSend === 'deepseek-v4-pro') {
      modelToSend = 'deepseek-chat';
    } else if (modelToSend?.startsWith('o1') || modelToSend?.startsWith('o3')) {
      modelToSend = 'gpt-5-omni';
    }
  }

  try {
    // 快照当前会话上下文
    const chatMessages = (getSession(data.value, sessionId)?.messages ?? [])
      .map((m) => ({ role: m.role, content: m.content }));

    const abortable = fasty.ai.chatStream(
      { messages: chatMessages, model: modelToSend },
      (chunk: AiStreamChunk) => {
        if (chunk.type === 'delta') {
          if (chunk.content) currentStreamContent.value += chunk.content;
          // 仅当开启深度思考时，才展示思维链
          if (reasoningEnabled.value && chunk.reasoning_content) {
            currentReasoningContent.value += chunk.reasoning_content;
          }

          // 兼容提炼 <think> 标签内容
          if (currentStreamContent.value.includes('<think>')) {
            const separated = separateThinkingAndContent(currentStreamContent.value);
            if (reasoningEnabled.value) {
              if (separated.reasoning) {
                currentReasoningContent.value = separated.reasoning;
              }
              currentStreamContent.value = separated.content;
            } else {
              // 关闭深度思考时彻底清洗过滤掉思考内容，只呈现纯净正文
              currentStreamContent.value = separated.content;
            }
          }

          scrollToBottom();
        } else if (chunk.type === 'done') {
          if (currentStreamContent.value.includes('<think>')) {
            const separated = separateThinkingAndContent(currentStreamContent.value);
            if (reasoningEnabled.value) {
              if (separated.reasoning) {
                currentReasoningContent.value = separated.reasoning;
              }
              currentStreamContent.value = separated.content;
            } else {
              currentStreamContent.value = separated.content;
            }
          }

          let finalContent = currentStreamContent.value;
          if (!finalContent.trim()) {
            if (chunk.finish_reason === 'length') {
              finalContent = `⚠️ ${t('aiChat.tokenLimitReached')}`;
            } else if (currentReasoningContent.value && reasoningEnabled.value) {
              finalContent = `⚠️ ${t('aiChat.noContentGenerated')}`;
            }
          }
          appendMessage(data.value, sessionId, {
            role: 'assistant',
            content: finalContent,
            reasoning_content: reasoningEnabled.value ? (currentReasoningContent.value || undefined) : undefined,
            timestamp: Date.now(),
          });
          currentStreamContent.value = '';
          currentReasoningContent.value = '';
          isStreaming.value = false;
          currentAbort = null;
          scrollToBottom(true);
        } else if (chunk.type === 'error') {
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
      },
    );
    currentAbort = abortable.abort.bind(abortable);
  } catch (e) {
    appendMessage(data.value, sessionId, {
      role: 'assistant',
      content: `⚠️ ${e instanceof Error ? e.message : String(e)}`,
      timestamp: Date.now(),
    });
    isStreaming.value = false;
    currentAbort = null;
    scrollToBottom(true);
  }
}

/** 停止生成 */
function stopGeneration() {
  if (currentAbort) {
    currentAbort();
    currentAbort = null;
  }
}

/** 重新生成最后一条回复 */
function regenerate() {
  const session = getActiveSession(data.value);
  if (!session || isStreaming.value || session.messages.length === 0) return;
  popLastAssistant(data.value, session.id);
  const last = session.messages[session.messages.length - 1];
  if (last && last.role === 'user') {
    session.messages.pop();
    inputText.value = last.content;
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
    setTimeout(() => { copiedIdx.value = null; }, 1500);
  } catch {
    // 忽略
  }
}

/** 选择模型 */
function selectModel(modelId: string) {
  selectedModel.value = modelId;
  showModelPicker.value = false;
}

/** 新建对话 */
function handleNewChat() {
  if (isStreaming.value) return;
  newSession(data.value);
  followScroll.value = true;
}

/** 切换会话 */
function handleSwitchSession(id: string) {
  if (isStreaming.value) return;
  switchSession(data.value, id);
  followScroll.value = true;
  nextTick(() => scrollToBottom(true));
}

/** 删除会话 */
function handleDeleteSession(id: string, e: Event) {
  e.stopPropagation();
  if (isStreaming.value) return;
  if (!window.confirm(t('aiChat.confirmDelete'))) return;
  deleteSession(data.value, id);
}

/** Enter 发送，Shift+Enter 换行 */
function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    void sendMessage();
  }
}

/** 输入框自动增高 */
function autoResize(e: Event) {
  const el = e.target as HTMLTextAreaElement;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
}

/** 绘画输入 Enter 生成 */
function handleDrawKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    void generateImage();
  }
}

// ─── 绘画 ───

/** 生成图片 */
async function generateImage() {
  const prompt = drawInput.value.trim();
  if (!prompt || isGenerating.value || !aiConfig.value?.enabled) return;
  isGenerating.value = true;
  drawError.value = '';
  try {
    const res = await fasty.ai.imageGenerate(prompt, selectedSize.value);
    const record: AiDrawRecord = {
      id: generateId(),
      prompt,
      path: res.path,
      size: res.size || selectedSize.value,
      createdAt: Date.now(),
    };
    addDrawRecord(data.value, record);
    selectedImageId.value = record.id;
    drawInput.value = '';
  } catch (e) {
    drawError.value = e instanceof Error ? e.message : String(e);
  } finally {
    isGenerating.value = false;
  }
}

/** 删除绘画记录 */
async function deleteImage(record: AiDrawRecord, e?: Event) {
  e?.stopPropagation();
  removeDrawRecord(data.value, record.id);
  if (selectedImageId.value === record.id) {
    selectedImageId.value = drawRecords.value[0]?.id ?? null;
  }
  try {
    await fasty.fs.delete(record.path);
  } catch {
    // 文件可能已不存在，忽略
  }
}

/** 复制绘画提示词 */
async function copyPrompt(record: AiDrawRecord) {
  try {
    await fasty.clipboard.write(record.prompt);
    copiedPromptId.value = record.id;
    setTimeout(() => { copiedPromptId.value = null; }, 1500);
  } catch {
    // 忽略
  }
}

/** 在 Finder 中显示图片 */
async function openInFolder(record: AiDrawRecord) {
  try {
    await fasty.shellShowInFolder(record.path);
  } catch (e) {
    console.error('打开所在文件夹失败:', e);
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
    const unlisten = await listen<{ key: string; value: string }>('setting-changed', (event) => {
      if (event.payload.key === 'ai_reasoning_enabled') {
        reasoningEnabled.value = event.payload.value !== 'false';
        if (!reasoningEnabled.value) {
          if (selectedModel.value === 'deepseek-v4-pro' || selectedModel.value === 'deepseek-reasoner') {
            if (aiConfig.value?.provider === 'deepseek') {
              selectedModel.value = 'deepseek-chat';
            }
          }
        }
      } else if (
        event.payload.key === 'ai_model' ||
        event.payload.key === 'ai_provider' ||
        event.payload.key === 'ai_enabled' ||
        event.payload.key === 'ai_base_url'
      ) {
        void loadConfig();
        void loadModels();
      }
    });
    unlisteners.push(unlisten);
  } catch {}
});

/** 数据变化 → 写回 pluginData（由 PluginView 自动防抖持久化到 SQLite） */
watch(data, (v) => {
  if (pluginData) pluginData.data = v;
}, { deep: true });

onUnmounted(() => {
  unlisteners.forEach((fn) => fn());
  if (currentAbort) {
    currentAbort();
  }
});
</script>

<template>
  <div class="ai-chat">
    <div class="ai-chat-layout">
      <!-- ═══ 侧边栏：会话历史 + 绘画画廊 ═══ -->
      <aside class="ai-sidebar">
        <div class="sidebar-brand">
          <div class="brand-logo">
            <Bot :size="16" />
          </div>
          <span class="brand-name">{{ $t('aiChat.appName') }}</span>
        </div>

        <button class="new-chat-btn" @click="handleNewChat" :disabled="isStreaming">
          <Plus :size="14" />
          <span>{{ $t('aiChat.newChat') }}</span>
        </button>

        <div class="sidebar-tabs">
          <button
            :class="['tab-btn', { active: activeTab === 'chat' }]"
            @click="activeTab = 'chat'"
          >
            <MessageSquare :size="13" />
            <span>{{ $t('aiChat.chatTab') }}</span>
          </button>
          <button
            :class="['tab-btn', { active: activeTab === 'draw' }]"
            @click="activeTab = 'draw'"
          >
            <Palette :size="13" />
            <span>{{ $t('aiChat.drawTab') }}</span>
          </button>
        </div>

        <!-- 会话列表 -->
        <div v-if="activeTab === 'chat'" class="sidebar-list">
          <div v-if="sessions.length === 0" class="sidebar-empty">
            <MessageSquare :size="22" class="sidebar-empty-icon" />
            <p>{{ $t('aiChat.noHistory') }}</p>
          </div>
          <div
            v-for="s in sessions"
            :key="s.id"
            :class="['session-item', { active: s.id === activeSession?.id }]"
            @click="handleSwitchSession(s.id)"
            @keydown.enter="handleSwitchSession(s.id)"
            role="button"
            tabindex="0"
            :aria-disabled="isStreaming"
          >
            <MessageSquare :size="13" class="session-icon" />
            <span class="session-title">{{ truncateText(s.title, 12) }}</span>
            <span class="session-time">{{ formatRelativeTime(s.updatedAt) }}</span>
            <button
              class="session-delete"
              @click="handleDeleteSession(s.id, $event)"
              :title="$t('aiChat.deleteSession')"
            >
              <Trash2 :size="11" />
            </button>
          </div>
        </div>

        <!-- 绘画画廊（缩略图） -->
        <div v-else class="sidebar-list">
          <div v-if="drawRecords.length === 0" class="sidebar-empty">
            <ImageIcon :size="22" class="sidebar-empty-icon" />
            <p>{{ $t('aiChat.draw.emptyHint') }}</p>
          </div>
          <div
            v-for="r in drawRecords"
            :key="r.id"
            :class="['draw-item', { active: r.id === selectedImageId }]"
            @click="selectedImageId = r.id"
          >
            <img :src="assetUrl(r.path)" class="draw-thumb" loading="lazy" alt="" />
            <div class="draw-item-meta">
              <span class="draw-item-title">{{ truncateText(r.prompt, 16) }}</span>
              <span class="draw-item-time">{{ formatRelativeTime(r.createdAt) }}</span>
            </div>
            <button class="draw-item-delete" @click="deleteImage(r, $event)" :title="$t('aiChat.draw.delete')">
              <Trash2 :size="11" />
            </button>
          </div>
        </div>
      </aside>

      <!-- ═══ 主区域 ═══ -->
      <main class="ai-main">
        <!-- 配置提示 -->
        <div v-if="configHint && configHintVisible" class="config-hint">
          <Settings2 :size="13" />
          <span>{{ configHint }}</span>
          <button class="config-hint-close" @click="configHintVisible = false">
            <X :size="11" />
          </button>
        </div>

        <!-- ─── 对话页签 ─── -->
        <template v-if="activeTab === 'chat'">
          <!-- 消息列表（已移除冗余顶部栏，垂直空间彻底释放） -->
          <div ref="chatContainer" class="chat-messages" @scroll="handleScroll">
            <div v-if="messages.length === 0 && !isStreaming" class="empty-state">
              <div class="empty-logo">
                <Bot :size="28" />
              </div>
              <p class="empty-text">{{ $t('aiChat.emptyHint') }}</p>
              <p class="empty-sub">{{ $t('aiChat.emptySubHint') }}</p>
            </div>

            <div v-for="(msg, idx) in messages" :key="idx" :class="['message', msg.role]">
              <div class="message-avatar" v-if="msg.role === 'assistant'">
                <Bot :size="14" />
              </div>
              <div class="message-body" :class="{ 'user-body': msg.role === 'user' }">
                <!-- 思考过程（折叠块） -->
                <details v-if="msg.role === 'assistant' && msg.reasoning_content" class="reasoning-block">
                  <summary class="reasoning-summary">
                    <Brain :size="12" class="reasoning-icon" />
                    <span>{{ $t('aiChat.thinkingDone') }}</span>
                    <ChevronDown :size="11" class="reasoning-caret" />
                  </summary>
                  <div class="reasoning-content" v-html="reasoningHtml(msg.reasoning_content)" />
                </details>
                <!-- 正文 -->
                <div v-if="msg.role === 'assistant' && msg.content" class="message-content markdown-body" v-html="messageHtml(msg.content)" />
                <div v-else-if="msg.role === 'assistant' && !msg.content" class="message-content empty-content-hint">
                  ⚠️ {{ $t('aiChat.noContentGenerated') }}
                </div>
                <div v-else-if="msg.role === 'user'" class="message-content user-text" v-text="msg.content" />
                <!-- 操作 -->
                <div class="message-actions" v-if="msg.role === 'assistant' && msg.content">
                  <button class="msg-action-btn" @click="copyMessage(idx)" :title="$t('common.copy')">
                    <Check v-if="copiedIdx === idx" :size="12" class="copied-icon" />
                    <Copy v-else :size="12" />
                  </button>
                </div>
              </div>
              <div class="message-avatar user-avatar" v-if="msg.role === 'user'">
                <User :size="13" />
              </div>
            </div>

            <!-- 流式输出中 -->
            <div v-if="isStreaming" class="message assistant">
              <div class="message-avatar">
                <Bot :size="14" />
              </div>
              <div class="message-body">
                <details v-if="currentReasoningContent" class="reasoning-block" open>
                  <summary class="reasoning-summary">
                    <Loader2 v-if="!currentStreamContent" :size="11" class="reasoning-spin" />
                    <Brain v-else :size="11" />
                    <span>{{ currentStreamContent ? $t('aiChat.thinkingDone') : $t('aiChat.thinking') }}</span>
                    <ChevronDown :size="11" class="reasoning-caret" />
                  </summary>
                  <div
                    ref="streamingReasoningEl"
                    class="reasoning-content"
                    @scroll="handleReasoningScroll"
                    v-html="reasoningHtml(currentReasoningContent)"
                  />
                </details>
                <div v-if="currentStreamContent" class="message-content markdown-body">
                  <div v-html="messageHtml(currentStreamContent)" /><span class="cursor-blink">▊</span>
                </div>
                <div v-else-if="!currentReasoningContent" class="message-content streaming-placeholder">
                  <Loader2 :size="13" class="reasoning-spin" />
                  <span>{{ $t('aiChat.thinking') }}…</span>
                </div>
              </div>
            </div>
          </div>

          <!-- 回到底部 -->
          <button
            v-if="isStreaming && !followScroll"
            class="scroll-bottom-btn"
            @click="jumpToBottom"
            :title="$t('aiChat.scrollBottom')"
          >
            <ArrowDown :size="14" />
          </button>

          <!-- 现代卡片式输入容器 -->
          <div class="chat-input-area">
            <div class="ai-input-card">
              <!-- 多行自适应输入文本域 -->
              <textarea
                v-model="inputText"
                class="chat-input"
                :placeholder="$t('aiChat.inputPlaceholder')"
                rows="1"
                @keydown="handleKeydown"
                @input="autoResize($event)"
                :disabled="!aiConfig?.enabled"
              />

              <!-- 输入卡片底部工具栏 -->
              <div class="input-card-toolbar">
                <!-- 左侧：功能药丸按钮组 -->
                <div class="toolbar-left">
                  <!-- 深度思考开关药丸 -->
                  <button
                    type="button"
                    class="tool-pill reasoning-pill"
                    :class="{ active: reasoningEnabled }"
                    @click="toggleReasoning"
                    :title="reasoningEnabled ? $t('aiChat.reasoningOn') : $t('aiChat.reasoningOff')"
                  >
                    <Brain :size="13" class="pill-icon" />
                    <span class="pill-text">{{ $t('aiChat.reasoningMode') }}</span>
                  </button>

                  <!-- 当前模型药丸（点击向上唤起模型选择浮层） -->
                  <div class="model-picker-pill-wrap">
                    <button
                      type="button"
                      class="tool-pill model-pill"
                      @click="showModelPicker = !showModelPicker"
                      :title="$t('aiChat.switchModel')"
                    >
                      <Bot :size="12" class="pill-icon" />
                      <span class="pill-text">{{ currentModelName }}</span>
                      <ChevronDown :size="10" />
                    </button>

                    <!-- 向上展开的模型下拉菜单 -->
                    <div v-if="showModelPicker" class="model-dropdown model-dropdown-up">
                      <button
                        v-for="m in models"
                        :key="m.id"
                        :class="['model-option', { active: selectedModel === m.id }]"
                        @click="selectModel(m.id)"
                      >
                        <span class="model-option-name">{{ m.name }}</span>
                        <span class="model-option-provider">{{ m.provider }}</span>
                      </button>
                      <button
                        :class="['model-option', { active: !selectedModel }]"
                        @click="selectModel('')"
                      >
                        <span class="model-option-name">{{ $t('aiChat.defaultModel') }}</span>
                        <span class="model-option-provider">{{ $t('aiChat.fromSettings') }}</span>
                      </button>
                    </div>
                  </div>

                  <!-- 重新生成 -->
                  <button
                    v-if="activeSession && !isStreaming && messages.length > 0"
                    type="button"
                    class="tool-pill regen-pill"
                    @click="regenerate"
                    :title="$t('aiChat.regenerate')"
                  >
                    <RefreshCw :size="11" class="pill-icon" />
                    <span class="pill-text">{{ $t('aiChat.regenerate') }}</span>
                  </button>
                </div>

                <!-- 右侧：提示与发送/停止操作区 -->
                <div class="toolbar-right">
                  <span class="shortcut-tip">{{ $t('aiChat.shortcutHint') }}</span>
                  <button
                    v-if="isStreaming"
                    class="stop-btn"
                    @click="stopGeneration"
                    :title="$t('aiChat.stop')"
                  >
                    <StopCircle :size="15" />
                  </button>
                  <button
                    v-else
                    class="send-btn"
                    :disabled="!canSend"
                    @click="sendMessage"
                    :title="$t('aiChat.send')"
                  >
                    <Send :size="14" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- ─── 绘画页签 ─── -->
        <template v-else>
          <header class="main-header">
            <div class="header-title-wrap">
              <Palette :size="15" class="header-title-icon" />
              <span class="header-title">{{ $t('aiChat.draw.title') }}</span>
            </div>
            <div class="header-actions">
              <div class="size-picker">
                <AppSelect
                  v-model="selectedSize"
                  :options="DRAW_SIZES.map((s) => ({ value: s, label: s }))"
                  size="sm"
                  :title="$t('aiChat.draw.sizeLabel')"
                />
              </div>
            </div>
          </header>

          <!-- 绘画舞台 -->
          <div class="draw-stage">
            <div v-if="selectedImage" class="draw-preview">
              <div class="draw-preview-img-wrap">
                <img :src="assetUrl(selectedImage.path)" class="draw-preview-img" alt="" />
              </div>
              <div class="draw-preview-meta">
                <span class="draw-preview-prompt">{{ selectedImage.prompt }}</span>
                <div class="draw-preview-actions">
                  <button class="msg-action-btn" @click="copyPrompt(selectedImage)">
                    <Check v-if="copiedPromptId === selectedImage.id" :size="12" class="copied-icon" />
                    <Copy v-else :size="12" />
                  </button>
                  <button class="msg-action-btn" @click="openInFolder(selectedImage)" :title="$t('aiChat.draw.openInFolder')">
                    <FolderOpen :size="12" />
                  </button>
                  <button class="msg-action-btn danger" @click="deleteImage(selectedImage)" :title="$t('aiChat.draw.delete')">
                    <Trash2 :size="12" />
                  </button>
                </div>
              </div>
            </div>
            <div v-else-if="isGenerating" class="draw-empty">
              <Loader2 :size="26" class="draw-loading-spin" />
              <p class="empty-text">{{ $t('aiChat.draw.generating') }}</p>
            </div>
            <div v-else class="draw-empty">
              <ImageIcon :size="30" class="empty-icon" />
              <p class="empty-text">{{ $t('aiChat.draw.emptyHint') }}</p>
              <p class="empty-sub">{{ $t('aiChat.draw.emptySubHint') }}</p>
            </div>
            <div v-if="drawError" class="draw-error">
              <span>⚠️ {{ drawError }}</span>
            </div>
          </div>

          <!-- 绘画输入区 -->
          <div class="chat-input-area">
            <div class="input-wrap">
              <textarea
                v-model="drawInput"
                class="chat-input"
                :placeholder="$t('aiChat.draw.placeholder')"
                rows="1"
                @keydown="handleDrawKeydown"
                @input="autoResize($event)"
                :disabled="!aiConfig?.enabled"
              />
              <div class="input-actions">
                <button
                  class="send-btn"
                  :disabled="!drawInput.trim() || isGenerating || !aiConfig?.enabled"
                  @click="generateImage"
                  :title="$t('aiChat.draw.generate')"
                >
                  <Loader2 v-if="isGenerating" :size="15" class="reasoning-spin" />
                  <Sparkles v-else :size="15" />
                </button>
              </div>
            </div>
            <div class="input-hint">
              <span class="shortcut-hint">{{ $t('aiChat.draw.sizeLabel') }}: {{ selectedSize }}</span>
            </div>
          </div>
        </template>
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

/* ═══ 侧边栏 ═══ */
.ai-sidebar {
  width: 200px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-secondary);
  border-right: 1px solid var(--color-border-light);
  overflow: hidden;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px 8px;
}

.brand-logo {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, var(--color-accent), #7b61ff);
  box-shadow: 0 2px 6px rgba(0, 122, 255, 0.35);
  flex-shrink: 0;
}

.brand-name {
  font-size: 13px;
  font-weight: 700;
  color: var(--color-text-primary);
  white-space: nowrap;
}

.new-chat-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  margin: 4px 12px 8px;
  padding: 7px 0;
  border: none;
  border-radius: var(--radius-md);
  background: var(--color-accent);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: filter 0.12s, opacity 0.12s;
}
.new-chat-btn:hover:not(:disabled) {
  filter: brightness(1.08);
}
.new-chat-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.sidebar-tabs {
  display: flex;
  gap: 4px;
  padding: 0 12px 8px;
}

.tab-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 5px 0;
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
}
.tab-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.tab-btn.active {
  background: var(--color-bg-primary);
  color: var(--color-accent);
  box-shadow: var(--shadow-sm);
}

.sidebar-list {
  flex: 1;
  overflow-y: auto;
  padding: 0 8px 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sidebar-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 24px 8px;
  color: var(--color-text-tertiary);
  font-size: 11px;
  text-align: center;
}
.sidebar-empty-icon {
  opacity: 0.4;
}

.session-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 12px;
  cursor: pointer;
  text-align: left;
  width: 100%;
  transition: background 0.12s;
}
.session-item:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.session-item.active {
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  color: var(--color-accent);
}
.session-item:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: -1px;
}
.session-icon {
  flex-shrink: 0;
}
.session-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.session-time {
  font-size: 10px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}
.session-delete,
.draw-item-delete {
  display: none;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  flex-shrink: 0;
}
.session-delete:hover,
.draw-item-delete:hover {
  color: var(--color-error);
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
}
.session-item:hover .session-delete,
.draw-item:hover .draw-item-delete {
  display: flex;
}

/* 绘画缩略图 */
.draw-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 0.12s;
  position: relative;
}
.draw-item:hover {
  background: var(--color-bg-tertiary);
}
.draw-item.active {
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
}
.draw-thumb {
  width: 34px;
  height: 34px;
  border-radius: var(--radius-sm);
  object-fit: cover;
  flex-shrink: 0;
  background: var(--color-bg-tertiary);
}
.draw-item-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.draw-item-title {
  font-size: 11px;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.draw-item-time {
  font-size: 10px;
  color: var(--color-text-tertiary);
}

/* ═══ 主区域 ═══ */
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

/* 输入卡片模型选择药丸包裹容器 */
.model-picker-pill-wrap {
  position: relative;
  display: inline-flex;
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

/* 向上弹出的模型下拉菜单 */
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

/* 尺寸选择 */
.size-select {
  padding: 5px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  font-size: 11px;
  cursor: pointer;
  outline: none;
}

/* 消息列表 */
.chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overscroll-behavior: contain;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  gap: 8px;
  padding: 40px 20px;
  color: var(--color-text-tertiary);
}
.empty-logo {
  width: 56px;
  height: 56px;
  border-radius: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, var(--color-accent), #7b61ff);
  box-shadow: 0 6px 16px rgba(0, 122, 255, 0.28);
  margin-bottom: 6px;
}
.empty-text {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-secondary);
}
.empty-sub {
  font-size: 12px;
  color: var(--color-text-tertiary);
}

.message {
  display: flex;
  gap: 10px;
  max-width: 100%;
}
.message.user {
  justify-content: flex-end;
}
.message-avatar {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 2px;
}
.message.assistant .message-avatar {
  background: linear-gradient(135deg, var(--color-accent), #7b61ff);
  color: #fff;
}
.user-avatar {
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
}
.message-body {
  max-width: 82%;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.message-content {
  font-size: 13px;
  line-height: 1.65;
  word-break: break-word;
}
.message.assistant .message-content {
  padding: 10px 14px;
  border-radius: 4px 14px 14px 14px;
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  border: 1px solid var(--color-border-light);
}
.empty-content-hint {
  color: var(--color-warning) !important;
  font-size: 12px;
  background: color-mix(in srgb, var(--color-warning) 8%, var(--color-bg-secondary)) !important;
  border: 1px dashed color-mix(in srgb, var(--color-warning) 40%, transparent) !important;
}
.message.user .message-content {
  padding: 9px 14px;
  border-radius: 14px 4px 14px 14px;
  background: var(--color-accent);
  color: #fff;
  white-space: pre-wrap;
}
.streaming-placeholder {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--color-text-tertiary);
}

/* 思考块 */
.reasoning-block {
  margin-bottom: 8px;
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: color-mix(in srgb, var(--color-bg-secondary) 70%, var(--color-bg-primary));
  transition: border-color 0.15s;
}
.reasoning-block:hover {
  border-color: color-mix(in srgb, var(--color-accent) 25%, var(--color-border));
}
.reasoning-summary {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  font-size: 11px;
  color: var(--color-text-secondary);
  cursor: pointer;
  user-select: none;
  background: color-mix(in srgb, var(--color-accent) 4%, var(--color-bg-secondary));
  list-style: none;
}
.reasoning-summary::-webkit-details-marker {
  display: none;
}
.reasoning-icon {
  color: var(--color-accent);
}
.thinking-label {
  font-weight: 500;
  color: var(--color-accent);
}
.reasoning-caret {
  margin-left: auto;
  transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1);
  color: var(--color-text-tertiary);
}
.reasoning-block[open] .reasoning-caret {
  transform: rotate(180deg);
}
.reasoning-spin {
  animation: spin 1.2s linear infinite;
  color: var(--color-accent);
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
.reasoning-content {
  padding: 8px 12px 10px;
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.65;
  max-height: 260px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border-top: 1px dashed var(--color-border-light);
  background: color-mix(in srgb, var(--color-bg-primary) 60%, transparent);
}
.reasoning-content::-webkit-scrollbar {
  width: 4px;
}
.reasoning-content::-webkit-scrollbar-track {
  background: transparent;
}
.reasoning-content::-webkit-scrollbar-thumb {
  background: var(--color-border);
  border-radius: 2px;
}
.reasoning-content::-webkit-scrollbar-thumb:hover {
  background: var(--color-text-tertiary);
}

/* 操作按钮 */
.message-actions {
  display: flex;
  gap: 4px;
  margin-top: 6px;
  padding-left: 4px;
  opacity: 0;
  transition: opacity 0.15s;
}
.message:hover .message-actions,
.draw-preview:hover .draw-preview-actions {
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
.msg-action-btn.danger:hover {
  color: var(--color-error);
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
}
.copied-icon {
  color: var(--color-success);
}

/* 流式光标 */
.cursor-blink {
  animation: blink 0.8s step-end infinite;
  color: var(--color-accent);
}
@keyframes blink {
  50% { opacity: 0; }
}

/* 回到底部按钮 */
.scroll-bottom-btn {
  position: absolute;
  bottom: 118px;
  left: 50%;
  transform: translateX(-50%);
  width: 34px;
  height: 34px;
  border: 1px solid var(--color-border);
  border-radius: 50%;
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  box-shadow: var(--shadow-md);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 20;
}
.scroll-bottom-btn:hover {
  color: var(--color-accent);
}

/* 现代卡片式输入区 */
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
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 15%, transparent), 0 4px 16px rgba(0, 0, 0, 0.08);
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

/* 输入卡片底栏工具条 */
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

/* 深度思考药丸：激活状态带有渐变与发光微晕 */
.reasoning-pill.active {
  border-color: color-mix(in srgb, var(--color-accent) 60%, transparent);
  background: linear-gradient(135deg, color-mix(in srgb, var(--color-accent) 15%, transparent), color-mix(in srgb, #9333ea 12%, transparent));
  color: var(--color-accent);
  box-shadow: 0 1px 4px color-mix(in srgb, var(--color-accent) 20%, transparent);
  font-weight: 500;
}

.model-pill {
  max-width: 140px;
}

.model-pill .pill-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shortcut-tip {
  font-size: 10px;
  color: var(--color-text-tertiary);
}

.send-btn, .stop-btn {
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

/* 绘画舞台 */
.draw-stage {
  flex: 1;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  position: relative;
  min-height: 0;
}
.draw-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 40px 20px;
  text-align: center;
}
.empty-icon {
  color: var(--color-text-tertiary);
  opacity: 0.4;
}
.draw-loading-spin {
  animation: spin 1.2s linear infinite;
  color: var(--color-accent);
}
.draw-preview {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  max-width: 460px;
  align-items: center;
}
.draw-preview-img-wrap {
  width: 100%;
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--color-bg-secondary);
  box-shadow: var(--shadow-md);
  border: 1px solid var(--color-border-light);
}
.draw-preview-img {
  width: 100%;
  display: block;
}
.draw-preview-meta {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
}
.draw-preview-prompt {
  flex: 1;
  font-size: 12px;
  color: var(--color-text-secondary);
  line-height: 1.5;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.draw-preview-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}
.draw-error {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  max-width: 90%;
  padding: 6px 14px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-error) 12%, var(--color-bg-primary));
  color: var(--color-error);
  font-size: 12px;
  border: 1px solid color-mix(in srgb, var(--color-error) 25%, transparent);
}

/* ═══ Markdown 内容样式 ═══ */
.markdown-body :deep(h1) {
  font-size: 1.35em;
  font-weight: 700;
  margin: 12px 0 8px;
  padding-bottom: 5px;
  border-bottom: 1px solid var(--color-border-light);
}
.markdown-body :deep(h2) {
  font-size: 1.2em;
  font-weight: 600;
  margin: 12px 0 6px;
}
.markdown-body :deep(h3) {
  font-size: 1.08em;
  font-weight: 600;
  margin: 10px 0 4px;
}
.markdown-body :deep(h4),
.markdown-body :deep(h5),
.markdown-body :deep(h6) {
  font-weight: 600;
  margin: 8px 0 4px;
}
.markdown-body :deep(p) {
  margin: 6px 0;
}
.markdown-body :deep(ul),
.markdown-body :deep(ol) {
  padding-left: 22px;
  margin: 6px 0;
}
.markdown-body :deep(li) {
  margin: 3px 0;
}
.markdown-body :deep(blockquote) {
  border-left: 3px solid var(--color-accent);
  padding: 4px 12px;
  margin: 8px 0;
  color: var(--color-text-secondary);
  background: var(--color-bg-secondary);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}
.markdown-body :deep(code) {
  font-family: var(--font-mono);
  font-size: 0.9em;
  padding: 1px 4px;
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
}
.markdown-body :deep(pre) {
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-tertiary);
  overflow-x: auto;
  margin: 8px 0;
}
.markdown-body :deep(pre code) {
  background: transparent;
  padding: 0;
}
.markdown-body :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 8px 0;
}
.markdown-body :deep(th),
.markdown-body :deep(td) {
  border: 1px solid var(--color-border);
  padding: 5px 9px;
  font-size: 12px;
}
.markdown-body :deep(th) {
  background: var(--color-bg-secondary);
  font-weight: 600;
}
.markdown-body :deep(hr) {
  border: none;
  border-top: 1px solid var(--color-border-light);
  margin: 10px 0;
}
.markdown-body :deep(a) {
  color: var(--color-accent);
  text-decoration: none;
}
.markdown-body :deep(a:hover) {
  text-decoration: underline;
}
.markdown-body :deep(img) {
  max-width: 100%;
  border-radius: var(--radius-md);
}
.markdown-body :deep(input[type="checkbox"]) {
  margin-right: 6px;
}
</style>