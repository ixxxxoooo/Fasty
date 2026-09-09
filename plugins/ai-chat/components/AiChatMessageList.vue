<!-- @author ixxxxoooo -->
<!-- AI 助手 — 消息列表（含思考内容展开 + 流式输出） -->
<script setup lang="ts">
import type { AiChatMessage } from '../aiChatStore';
import { ArrowDown, Bot, Brain, Check, ChevronDown, Copy, Loader2, User } from 'lucide-vue-next';
import { computed } from 'vue';
import { renderMarkdown } from '@/composables/useMarkdown';

const props = defineProps<{
  messages: AiChatMessage[]
  isStreaming: boolean
  currentStreamContent: string
  currentReasoningContent: string
  copiedIdx: number | null
  followScroll: boolean
  bindChatContainer: (el: HTMLDivElement | null) => void
  bindStreamingReasoningEl: (el: HTMLDivElement | null) => void
}>();

const emit = defineEmits<{
  scroll: []
  reasoningScroll: []
  jumpToBottom: []
  copyMessage: [idx: number]
}>();

/** 绑定滚动容器 ref */
function setChatContainer(el: unknown) {
  props.bindChatContainer(el instanceof HTMLDivElement ? el : null);
}

/** 绑定流式思考区 ref */
function setStreamingReasoningEl(el: unknown) {
  props.bindStreamingReasoningEl(el instanceof HTMLDivElement ? el : null);
}

// 预缓存已完成消息的 Markdown 渲染结果，避免每次 render 都重新解析（AGENTS.md 第 8 节）
const messagesHtmlCache = computed(() =>
  props.messages.map(msg => ({
    content: msg.content ? renderMarkdown(msg.content) : '',
    reasoning: msg.reasoning_content ? renderMarkdown(msg.reasoning_content) : '',
  })),
);

// 流式输出内容单独 computed，仅在流式内容变化时重算
const streamContentHtml = computed(() =>
  props.currentStreamContent ? renderMarkdown(props.currentStreamContent) : '',
);
const streamReasoningHtml = computed(() =>
  props.currentReasoningContent ? renderMarkdown(props.currentReasoningContent) : '',
);
</script>

<template>
  <div class="message-list-wrap">
    <div :ref="setChatContainer" class="chat-messages" @scroll="emit('scroll')">
      <div v-if="messages.length === 0 && !isStreaming" class="empty-state">
        <div class="empty-logo">
          <Bot :size="28" />
        </div>
        <p class="empty-text">
          {{ $t('aiChat.emptyHint') }}
        </p>
        <p class="empty-sub">
          {{ $t('aiChat.emptySubHint') }}
        </p>
      </div>

      <div v-for="(msg, idx) in messages" :key="msg.timestamp" class="message" :class="[msg.role]">
        <div v-if="msg.role === 'assistant'" class="message-avatar">
          <Bot :size="14" />
        </div>
        <div class="message-body" :class="{ 'user-body': msg.role === 'user' }">
          <details v-if="msg.role === 'assistant' && msg.reasoning_content" class="reasoning-block">
            <summary class="reasoning-summary">
              <Brain :size="12" class="reasoning-icon" />
              <span>{{ $t('aiChat.thinkingDone') }}</span>
              <ChevronDown :size="11" class="reasoning-caret" />
            </summary>
            <div class="reasoning-content" v-html="messagesHtmlCache[idx].reasoning" />
          </details>
          <div
            v-if="msg.role === 'assistant' && msg.content"
            class="message-content markdown-body"
            v-html="messagesHtmlCache[idx].content"
          />
          <div v-else-if="msg.role === 'assistant' && !msg.content" class="message-content empty-content-hint">
            ⚠️ {{ $t('aiChat.noContentGenerated') }}
          </div>
          <div v-else-if="msg.role === 'user'" class="message-content user-text" v-text="msg.content" />
          <div v-if="msg.role === 'assistant' && msg.content" class="message-actions">
            <button class="msg-action-btn" :title="$t('common.copy')" @click="emit('copyMessage', idx)">
              <Check v-if="copiedIdx === idx" :size="12" class="copied-icon" />
              <Copy v-else :size="12" />
            </button>
          </div>
        </div>
        <div v-if="msg.role === 'user'" class="message-avatar user-avatar">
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
              :ref="setStreamingReasoningEl"
              class="reasoning-content"
              @scroll="emit('reasoningScroll')"
              v-html="streamReasoningHtml"
            />
          </details>
          <div v-if="currentStreamContent" class="message-content markdown-body">
            <div v-html="streamContentHtml" />
            <span class="cursor-blink">▊</span>
          </div>
          <div v-else-if="!currentReasoningContent" class="message-content streaming-placeholder">
            <Loader2 :size="13" class="reasoning-spin" />
            <span>{{ $t('aiChat.thinking') }}…</span>
          </div>
        </div>
      </div>
    </div>

    <button
      v-if="isStreaming && !followScroll"
      class="scroll-bottom-btn"
      :title="$t('aiChat.scrollBottom')"
      @click="emit('jumpToBottom')"
    >
      <ArrowDown :size="14" />
    </button>
  </div>
</template>

<style scoped>
.message-list-wrap {
  flex: 1;
  min-height: 0;
  position: relative;
  display: flex;
  flex-direction: column;
}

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
  to {
    transform: rotate(360deg);
  }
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

.message-actions {
  display: flex;
  gap: 4px;
  margin-top: 6px;
  padding-left: 4px;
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

.cursor-blink {
  animation: blink 0.8s step-end infinite;
  color: var(--color-accent);
}
@keyframes blink {
  50% {
    opacity: 0;
  }
}

.scroll-bottom-btn {
  position: absolute;
  bottom: 8px;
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
.markdown-body :deep(input[type='checkbox']) {
  margin-right: 6px;
}
</style>
