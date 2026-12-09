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
  border-bottom: 0.5px solid var(--color-fill-active);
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
  background: var(--color-accent-soft);
  color: var(--color-accent);
  font-size: var(--text-xs);
  font-weight: 600;
  border-radius: var(--radius-lg);
  flex-shrink: 0;
}

.sp-tab-segment {
  display: flex;
  align-items: center;
  background: var(--color-fill-hover);
  padding: 2px;
  border-radius: var(--radius-md);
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
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-text-muted);
  cursor: pointer;
  transition: all var(--duration-normal) ease;
}

.sp-tab-btn:hover {
  color: var(--color-text-primary);
}

.sp-tab-btn.active {
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  box-shadow: 0 1px 3px var(--color-fill-active);
  font-weight: 600;
}

.sp-dock-badge {
  font-size: var(--text-2xs);
  padding: 2px 6px;
  background: var(--color-accent-soft);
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
  background: var(--color-fill-active);
  color: var(--color-text-primary);
}

.sp-dock-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px 6px;
  border-bottom: 0.5px solid var(--color-fill-active);
}
.sp-dock-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-text-primary);
}
.sp-icon-btn {
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 4px;
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    background 0.12s,
    color 0.12s;
}
.sp-icon-btn:hover {
  background: var(--color-fill-active);
  color: var(--color-text-primary);
}

.sp-accent-color {
  color: var(--color-accent);
}
</style>

<style></style>
