<!-- @author ixxxxoooo -->
<!-- 超级面板头部：有选区/无选区双场景 -->
<script setup lang="ts">
import type { ActiveWindowInfo } from '@/types';
import { Bot, FolderOpen, Globe, LayoutGrid, Settings, Sparkles, X } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';

defineProps<{
  hasContext: boolean
  windowInfo: ActiveWindowInfo | null
  activeTab: 'context' | 'dock'
}>();

const emit = defineEmits<{
  'update:activeTab': [tab: 'context' | 'dock']
  'close': []
  'openSettings': []
}>();

const { t } = useI18n();
</script>

<template>
  <!-- 场景 1：有选区/上下文 -->
  <div v-if="hasContext" class="sp-header">
    <div class="sp-source-badge">
      <Globe v-if="windowInfo?.app_name.includes('Safari') || windowInfo?.app_name.includes('Chrome')" :size="12" />
      <FolderOpen v-else-if="windowInfo?.app_name === 'Finder'" :size="12" />
      <Bot v-else :size="12" />
      <span class="sp-source-name">{{ windowInfo?.app_name || t('superPanel.selectedText') }}</span>
    </div>

    <div class="sp-tab-segment">
      <button
        class="sp-tab-btn"
        :class="[{ active: activeTab === 'context' }]"
        @click="emit('update:activeTab', 'context')"
      >
        <Sparkles :size="12" />
        <span>{{ t('superPanel.tabContext') }}</span>
      </button>
      <button class="sp-tab-btn" :class="[{ active: activeTab === 'dock' }]" @click="emit('update:activeTab', 'dock')">
        <LayoutGrid :size="12" />
        <span>{{ t('superPanel.tabDock') }}</span>
      </button>
    </div>

    <div class="sp-header-spacer" />

    <button class="sp-icon-btn" :title="t('superPanel.tools.settings')" @click="emit('openSettings')">
      <Settings :size="13" />
    </button>

    <button class="sp-close-btn" :title="t('common.close')" @click="emit('close')">
      <X :size="13" />
    </button>
  </div>

  <!-- 场景 2：空白唤醒（无选区） -->
  <div v-else class="sp-dock-header">
    <div class="sp-dock-title">
      <Sparkles :size="14" class="sp-accent-color" />
      <span>{{ t('superPanel.quickDockTitle') }}</span>
      <span class="sp-dock-badge">{{ t('superPanel.tabDock') }}</span>
    </div>
    <div class="sp-header-controls">
      <button class="sp-icon-btn" :title="t('superPanel.tools.settings')" @click="emit('openSettings')">
        <Settings :size="14" />
      </button>
      <button class="sp-close-btn" :title="t('common.close')" @click="emit('close')">
        <X :size="13" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.sp-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px 6px;
  border-bottom: 0.5px solid rgba(0, 0, 0, 0.06);
}

.sp-header-spacer {
  flex: 1;
}

.sp-header-controls {
  display: flex;
  align-items: center;
  gap: 4px;
}

.sp-source-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  background: rgba(0, 122, 255, 0.1);
  color: var(--color-accent);
  font-size: 11px;
  font-weight: 600;
  border-radius: 12px;
  flex-shrink: 0;
}

.sp-tab-segment {
  display: flex;
  align-items: center;
  background: rgba(0, 0, 0, 0.05);
  padding: 2px;
  border-radius: 8px;
  gap: 2px;
  margin-left: 2px;
}

.sp-tab-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border: none;
  background: transparent;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 500;
  color: var(--color-text-muted);
  cursor: pointer;
  transition: all 0.15s ease;
}

.sp-tab-btn:hover {
  color: var(--color-text-primary);
}

.sp-tab-btn.active {
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  font-weight: 600;
}

.sp-dock-badge {
  font-size: 10px;
  padding: 2px 6px;
  background: rgba(0, 122, 255, 0.1);
  color: var(--color-accent);
  border-radius: 6px;
  font-weight: 600;
  margin-left: 4px;
}

.sp-close-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  border-radius: 50%;
  cursor: pointer;
  transition:
    background 0.12s,
    color 0.12s;
}
.sp-close-btn:hover {
  background: rgba(0, 0, 0, 0.06);
  color: var(--color-text-primary);
}

.sp-dock-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px 6px;
  border-bottom: 0.5px solid rgba(0, 0, 0, 0.06);
}
.sp-dock-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}
.sp-icon-btn {
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    background 0.12s,
    color 0.12s;
}
.sp-icon-btn:hover {
  background: rgba(0, 0, 0, 0.06);
  color: var(--color-text-primary);
}

.sp-accent-color {
  color: var(--color-accent);
}
</style>

<style>
:root.dark .sp-header,
:root.dark .sp-dock-header {
  border-color: rgba(255, 255, 255, 0.08);
}
:root.dark .sp-source-badge {
  background: rgba(10, 132, 255, 0.15);
}
:root.dark .sp-tab-segment {
  background: rgba(255, 255, 255, 0.08);
}
:root.dark .sp-tab-btn.active {
  background: rgba(255, 255, 255, 0.18);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
}
</style>
