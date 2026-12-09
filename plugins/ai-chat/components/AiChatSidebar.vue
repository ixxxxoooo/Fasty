<!-- @author ixxxxoooo -->
<!-- AI 助手 — 左侧会话列表 + 绘画缩略图 -->
<script setup lang="ts">
import type { AiChatData, AiChatSession, AiDrawRecord } from '../aiChatStore';
import { Bot, Image as ImageIcon, MessageSquare, Palette, Plus, Trash2 } from 'lucide-vue-next';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { formatRelativeTime as formatRelativeTimeAt } from '@/utils/time';
import { sortedSessions, truncateText } from '../aiChatStore';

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
const { locale } = useI18n();
/** 按当前界面语言格式化相对时间 */
function formatRelativeTime(ts: number): string {
  return formatRelativeTimeAt(ts, locale.value);
}

const sessions = computed<AiChatSession[]>(() => sortedSessions(props.data));
const drawRecords = computed<AiDrawRecord[]>(() => props.data.drawRecords);

function assetUrl(path: string): string {
  return fasty.convertFileSrc(path);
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
        class="session-item"
        :class="[{ active: s.id === activeSessionId }]"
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
        class="draw-item"
        :class="[{ active: r.id === selectedImageId }]"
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
@import './AiChatSidebar.css';
</style>
