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
@import './AiChatMessageList.css';
</style>
