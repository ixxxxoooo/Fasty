<!-- @author ixxxxoooo -->
<!-- AI 助手 — 左侧会话列表 + 绘画缩略图 -->
<script setup lang="ts">
import type { AiChatData, AiChatSession, AiDrawRecord } from '../aiChatStore';
import { convertFileSrc } from '@tauri-apps/api/core';
import { Bot, Image as ImageIcon, MessageSquare, Palette, Plus, Trash2 } from 'lucide-vue-next';
import { computed } from 'vue';
import {

  formatRelativeTime,
  sortedSessions,
  truncateText,
} from '../aiChatStore';

const props = defineProps<{
  data: AiChatData
  activeTab: 'chat' | 'draw'
  activeSessionId: string | null
  selectedImageId: string | null
  isStreaming: boolean
}>();

const emit = defineEmits<{
  'update:activeTab': [tab: 'chat' | 'draw']
  'update:selectedImageId': [id: string | null]
  'newChat': []
  'switchSession': [id: string]
  'deleteSession': [id: string, e: Event]
  'deleteImage': [record: AiDrawRecord, e?: Event]
}>();

const sessions = computed<AiChatSession[]>(() => sortedSessions(props.data));
const drawRecords = computed<AiDrawRecord[]>(() => props.data.drawRecords);

function assetUrl(path: string): string {
  return convertFileSrc(path);
}
</script>

<template>
  <aside class="ai-sidebar">
    <div class="sidebar-brand">
      <div class="brand-logo">
        <Bot :size="16" />
      </div>
      <span class="brand-name">{{ $t('aiChat.appName') }}</span>
    </div>

    <button class="new-chat-btn" :disabled="isStreaming" @click="emit('newChat')">
      <Plus :size="14" />
      <span>{{ $t('aiChat.newChat') }}</span>
    </button>

    <div class="sidebar-tabs">
      <button class="tab-btn" :class="[{ active: activeTab === 'chat' }]" @click="emit('update:activeTab', 'chat')">
        <MessageSquare :size="13" />
        <span>{{ $t('aiChat.chatTab') }}</span>
      </button>
      <button class="tab-btn" :class="[{ active: activeTab === 'draw' }]" @click="emit('update:activeTab', 'draw')">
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
        class="session-item" :class="[{ active: s.id === activeSessionId }]"
        role="button"
        tabindex="0"
        :aria-disabled="isStreaming"
        @click="emit('switchSession', s.id)"
        @keydown.enter="emit('switchSession', s.id)"
      >
        <MessageSquare :size="13" class="session-icon" />
        <span class="session-title">{{ truncateText(s.title, 12) }}</span>
        <span class="session-time">{{ formatRelativeTime(s.updatedAt) }}</span>
        <button class="session-delete" :title="$t('aiChat.deleteSession')" @click="emit('deleteSession', s.id, $event)">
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
        class="draw-item" :class="[{ active: r.id === selectedImageId }]"
        @click="emit('update:selectedImageId', r.id)"
      >
        <img :src="assetUrl(r.path)" class="draw-thumb" loading="lazy" alt="">
        <div class="draw-item-meta">
          <span class="draw-item-title">{{ truncateText(r.prompt, 16) }}</span>
          <span class="draw-item-time">{{ formatRelativeTime(r.createdAt) }}</span>
        </div>
        <button class="draw-item-delete" :title="$t('aiChat.draw.delete')" @click="emit('deleteImage', r, $event)">
          <Trash2 :size="11" />
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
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
  transition:
    filter 0.12s,
    opacity 0.12s;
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
  transition:
    background 0.12s,
    color 0.12s;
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
</style>
