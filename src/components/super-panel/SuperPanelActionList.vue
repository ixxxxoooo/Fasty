<!-- @author ixxxxoooo -->
<!-- 超级面板操作列表 -->
<script setup lang="ts">
import type { ActionItem, InlineActionResult } from '@/composables/super-panel/useSuperPanelActions';
import { Search } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';

defineProps<{
  actionList: ActionItem[]
  selectedIndex: number
  inlineAction: InlineActionResult | null
}>();

const emit = defineEmits<{
  'update:selectedIndex': [index: number]
  'select': [item: ActionItem]
}>();

const { t } = useI18n();
</script>

<template>
  <div v-if="actionList.length > 0" class="sp-action-list">
    <button
      v-for="(item, idx) in actionList"
      :key="item.id"
      class="sp-action"
      :class="[{ active: idx === selectedIndex }]"
      @click="emit('select', item)"
      @mouseenter="emit('update:selectedIndex', idx)"
    >
      <div class="sp-action-icon-wrap">
        <component :is="item.icon" :size="16" />
      </div>
      <div class="sp-action-body">
        <span class="sp-action-label">{{ item.label }}</span>
        <span v-if="item.typeBadge" class="sp-action-badge">{{ item.typeBadge }}</span>
      </div>
      <span v-if="item.pluginName" class="sp-action-source">{{ item.pluginName }}</span>
      <span class="sp-action-key">{{ idx < 9 ? idx + 1 : '' }}</span>
    </button>
  </div>

  <div v-else-if="!inlineAction" class="sp-empty">
    <Search :size="20" class="sp-empty-icon" />
    <span>{{ t('superPanel.noMatch') }}</span>
  </div>
</template>

<style scoped>
.sp-action-list {
  padding: 4px 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sp-action {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 10px;
  border: none;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s;
}
.sp-action:hover {
  background: rgba(0, 0, 0, 0.04);
}
.sp-action.active {
  background: #007aff;
}
.sp-action.active .sp-action-label,
.sp-action.active .sp-action-key {
  color: #ffffff;
}
.sp-action.active .sp-action-icon-wrap {
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}
.sp-action.active .sp-action-badge {
  background: rgba(255, 255, 255, 0.2);
  color: rgba(255, 255, 255, 0.9);
}
.sp-action.active .sp-action-source {
  color: rgba(255, 255, 255, 0.7);
}

.sp-action-icon-wrap {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.04);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6e6e73;
  flex-shrink: 0;
}
.sp-action-body {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.sp-action-label {
  font-size: 13px;
  font-weight: 500;
  color: #1d1d1f;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sp-action-badge {
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.05);
  color: #86868b;
  flex-shrink: 0;
}
.sp-action-source {
  font-size: 11px;
  color: #86868b;
  flex-shrink: 0;
}
.sp-action-key {
  font-size: 10px;
  font-weight: 600;
  color: #86868b;
  width: 16px;
  text-align: right;
  flex-shrink: 0;
}

.sp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 24px 16px;
  color: #86868b;
  font-size: 12px;
}
.sp-empty-icon {
  opacity: 0.35;
}
</style>

<style>
:root.dark .sp-action-label {
  color: #f5f5f7;
}
:root.dark .sp-action-source {
  color: #98989d;
}
:root.dark .sp-action-icon-wrap {
  background: rgba(255, 255, 255, 0.08);
  color: #98989d;
}
:root.dark .sp-action:hover {
  background: rgba(255, 255, 255, 0.06);
}
:root.dark .sp-action.active {
  background: #0a84ff;
}
:root.dark .sp-action-badge {
  background: rgba(255, 255, 255, 0.08);
  color: #98989d;
}
</style>
