<!-- @author ixxxxoooo -->
<!-- 超级面板 Dock 工作台（常用工具/最近/剪贴板） -->
<script setup lang="ts">
import type { Component } from 'vue';
import { ChevronRight, ClipboardList, Copy } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';
import { usePluginsStore } from '@/stores/plugins';
import { getPluginIconComponent } from '@/utils/pluginIcons';

/** 空白桌面态：最近使用条目 */
export interface RecentUsageItem {
  id: string
  title: string
  subtitle?: string
  icon?: string
  item_type?: string
  plugin_id?: string
}

/** 快捷工具渲染项 */
export interface QuickToolItem {
  id: string
  name: string
  iconComponent: Component
  action: () => void | Promise<void>
}

defineProps<{
  quickTools: QuickToolItem[]
  showRecents: boolean
  recentPlugins: RecentUsageItem[]
  showClipboard: boolean
  latestClipboard: string
}>();

const emit = defineEmits<{
  recentClick: [item: RecentUsageItem]
  fillClipboard: []
  copyClipboard: [text: string]
}>();

const { t } = useI18n();
const pluginsStore = usePluginsStore();

/** 解析最近使用条目的图标组件 */
function resolvePluginIcon(pluginId?: string, fallbackIcon?: string) {
  if (pluginId) {
    const plugin = pluginsStore.plugins.find(p => p.id === pluginId);
    if (plugin?.icon)
      return getPluginIconComponent(plugin.icon);
    if (plugin?.features?.[0]?.icon)
      return getPluginIconComponent(plugin.features[0].icon);
  }
  return getPluginIconComponent(fallbackIcon || 'puzzle');
}
</script>

<template>
  <div class="sp-grid-container">
    <div class="sp-section-heading">
      {{ t('superPanel.quickTools') }}
    </div>
    <div class="sp-grid-tools">
      <button v-for="tool in quickTools" :key="tool.id" class="sp-tool-card" @click="tool.action()">
        <div class="sp-tool-icon">
          <component :is="tool.iconComponent" :size="18" />
        </div>
        <span class="sp-tool-name">{{ tool.name }}</span>
      </button>
    </div>
  </div>

  <div v-if="showRecents && recentPlugins.length > 0" class="sp-recent-section">
    <div class="sp-section-heading">
      {{ t('superPanel.recentUsed') }}
    </div>
    <div class="sp-recent-list">
      <button v-for="item in recentPlugins" :key="item.id" class="sp-recent-row" @click="emit('recentClick', item)">
        <component :is="resolvePluginIcon(item.plugin_id || item.id, item.icon)" :size="14" class="sp-recent-icon" />
        <span class="sp-recent-name">{{ item.title }}</span>
        <span v-if="item.subtitle && item.item_type === 'app'" class="sp-recent-sub">{{
          item.subtitle.split('/').pop() || item.subtitle
        }}</span>
        <ChevronRight :size="12" class="sp-recent-arrow" />
      </button>
    </div>
  </div>

  <div
    v-if="showClipboard && latestClipboard"
    class="sp-clip-card clickable"
    :title="t('superPanel.replaceHint')"
    @dblclick="emit('fillClipboard')"
    @click="emit('fillClipboard')"
  >
    <div class="sp-clip-header">
      <div class="sp-clip-title">
        <ClipboardList :size="12" />
        <span>{{ t('superPanel.clipboardRecent') }}</span>
      </div>
      <button
        class="sp-clip-copy-btn"
        :title="t('superPanel.action.copyClipboard')"
        @click.stop="emit('copyClipboard', latestClipboard)"
      >
        <Copy :size="11" />
        <span>{{ t('superPanel.action.copyClipboard') }}</span>
      </button>
    </div>
    <div class="sp-clip-snippet">
      {{ latestClipboard }}
    </div>
  </div>
</template>

<style scoped>
.sp-section-heading {
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--color-text-muted);
  margin-bottom: 6px;
  letter-spacing: 0.2px;
}

.sp-grid-container {
  padding: 8px 12px;
}
.sp-grid-tools {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.sp-tool-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 8px 4px;
  background: color-mix(in srgb, var(--color-bg-secondary) 70%, transparent);
  border: 0.5px solid var(--color-fill-hover);
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.14s cubic-bezier(0.16, 1, 0.3, 1);
}
.sp-tool-card:hover {
  background: var(--color-bg-primary);
  border-color: var(--color-accent-ring);
  transform: translateY(-2px);
  box-shadow: 0 4px 10px var(--color-fill-hover);
}
.sp-tool-icon {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  background: var(--color-accent-soft);
  color: var(--color-accent);
  display: flex;
  align-items: center;
  justify-content: center;
}
.sp-tool-name {
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-text-primary);
  white-space: nowrap;
}

.sp-recent-section {
  padding: 4px 12px;
}
.sp-recent-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sp-recent-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  border: none;
  background: transparent;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  transition: background 0.12s;
}
.sp-recent-row:hover {
  background: var(--color-fill-hover);
}
.sp-recent-icon {
  color: var(--color-text-muted);
}
.sp-recent-name {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  font-weight: 500;
  flex: 1;
}
.sp-recent-sub {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 130px;
  margin-right: 4px;
}
.sp-recent-arrow {
  color: #c7c7cc;
}

.sp-clip-card {
  margin: 6px 12px 4px;
  padding: 6px 10px;
  background: var(--color-fill-hover);
  border-radius: var(--radius-md);
}
.sp-clip-card.clickable {
  cursor: pointer;
  transition: background var(--duration-normal) ease;
}
.sp-clip-card.clickable:hover {
  background: var(--color-fill-active);
}
.sp-clip-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 3px;
}
.sp-clip-title {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--color-text-muted);
}
.sp-clip-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: none;
  background: var(--color-fill-hover);
  color: var(--color-accent);
  font-size: var(--text-2xs);
  font-weight: 500;
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all var(--duration-normal) ease;
}
.sp-clip-copy-btn:hover {
  background: var(--color-accent-soft);
}
.sp-clip-snippet {
  font-size: var(--text-xs);
  color: #48484a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

<style></style>
