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
  font-size: 11px;
  font-weight: 600;
  color: #86868b;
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
  background: rgba(255, 255, 255, 0.6);
  border: 0.5px solid rgba(0, 0, 0, 0.05);
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.14s cubic-bezier(0.16, 1, 0.3, 1);
}
.sp-tool-card:hover {
  background: #ffffff;
  border-color: rgba(0, 122, 255, 0.3);
  transform: translateY(-2px);
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.05);
}
.sp-tool-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: rgba(0, 122, 255, 0.08);
  color: #007aff;
  display: flex;
  align-items: center;
  justify-content: center;
}
.sp-tool-name {
  font-size: 11px;
  font-weight: 500;
  color: #1d1d1f;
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
  background: rgba(0, 0, 0, 0.04);
}
.sp-recent-icon {
  color: #86868b;
}
.sp-recent-name {
  font-size: 12px;
  color: #1d1d1f;
  font-weight: 500;
  flex: 1;
}
.sp-recent-sub {
  font-size: 11px;
  color: #86868b;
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
  background: rgba(0, 0, 0, 0.03);
  border-radius: 8px;
}
.sp-clip-card.clickable {
  cursor: pointer;
  transition: background 0.15s ease;
}
.sp-clip-card.clickable:hover {
  background: rgba(0, 0, 0, 0.06);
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
  font-size: 10px;
  font-weight: 600;
  color: #86868b;
}
.sp-clip-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: none;
  background: rgba(0, 0, 0, 0.05);
  color: #007aff;
  font-size: 10px;
  font-weight: 500;
  padding: 2px 6px;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.sp-clip-copy-btn:hover {
  background: rgba(0, 122, 255, 0.12);
}
.sp-clip-snippet {
  font-size: 11px;
  color: #48484a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

<style>
:root.dark .sp-tool-name,
:root.dark .sp-recent-name {
  color: #f5f5f7;
}
:root.dark .sp-recent-sub {
  color: #98989d;
}
:root.dark .sp-tool-card {
  background: rgba(44, 44, 46, 0.6);
  border-color: rgba(255, 255, 255, 0.08);
}
:root.dark .sp-tool-card:hover {
  background: rgba(58, 58, 60, 0.9);
}
:root.dark .sp-clip-card {
  background: rgba(255, 255, 255, 0.05);
}
:root.dark .sp-clip-snippet {
  color: #d1d1d6;
}
:root.dark .sp-clip-copy-btn {
  background: rgba(255, 255, 255, 0.08);
  color: #0a84ff;
}
:root.dark .sp-clip-copy-btn:hover {
  background: rgba(10, 132, 255, 0.2);
}
</style>
