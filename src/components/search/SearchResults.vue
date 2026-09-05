<!-- @author ygw -->
<!-- 搜索结果列表 — 高亮仅跟随键盘，鼠标点击直接选中 -->
<script setup lang="ts">
import { ref, watch, nextTick, type Component } from 'vue';
import {
  Braces,
  Clock,
  Calculator,
  Clipboard,
  Settings,
  Command,
  Search,
  Puzzle,
  Wrench,
} from 'lucide-vue-next';
import { cn } from '@/utils/cn';
import type { SearchItem } from '@/types';

interface Props {
  results: SearchItem[];
  selectedIndex: number;
  isLoading?: boolean;
  emptyText?: string;
}

const props = withDefaults(defineProps<Props>(), {
  isLoading: false,
  emptyText: '未找到匹配项',
});

const emit = defineEmits<{
  select: [index: number];
  activate: [item: SearchItem];
}>();

const listRef = ref<HTMLElement | null>(null);
const itemRefs = ref<(HTMLElement | null)[]>([]);

/** 图标名称到组件的映射 */
const iconMap: Record<string, Component> = {
  braces: Braces,
  clock: Clock,
  calculator: Calculator,
  clipboard: Clipboard,
  settings: Settings,
  command: Command,
  search: Search,
  tool: Wrench,
  plugin: Puzzle,
};

/**
 * 获取图标组件
 * @param iconName 图标名称
 * @returns 对应的图标组件
 */
function getIcon(iconName: string): Component {
  return iconMap[iconName] ?? Wrench;
}

/**
 * 获取类型标签文本
 * @param type 条目类型
 * @returns 中文标签
 */
function getTypeLabel(type: SearchItem['item_type']): string {
  switch (type) {
    case 'plugin':
      return '插件';
    case 'command':
      return '命令';
    case 'setting':
      return '设置';
    default:
      return type;
  }
}

/** 选中索引变化时滚动到可见区域 */
watch(
  () => props.selectedIndex,
  async (index) => {
    await nextTick();
    const el = itemRefs.value[index];
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  },
);

/**
 * 鼠标点击 — 直接激活该条目
 * @param item 搜索项
 * @param index 索引
 */
function handleClick(item: SearchItem, index: number) {
  emit('select', index);
  emit('activate', item);
}
</script>

<template>
  <div ref="listRef" class="search-results">
    <!-- 加载状态 -->
    <div v-if="isLoading" class="empty-state">
      <span class="loading-text">搜索中...</span>
    </div>

    <!-- 空状态 -->
    <div v-else-if="results.length === 0" class="empty-state">
      <Search :size="32" class="empty-icon" />
      <span>{{ emptyText }}</span>
    </div>

    <!-- 结果列表 -->
    <ul v-else class="results-list">
      <li
        v-for="(item, index) in results"
        :key="item.id"
        :ref="(el) => (itemRefs[index] = el as HTMLElement)"
        :class="cn('result-item', { selected: index === selectedIndex })"
        @click="handleClick(item, index)"
      >
        <div class="result-icon">
          <component :is="getIcon(item.icon)" :size="18" />
        </div>
        <div class="result-content">
          <span class="result-title">{{ item.title }}</span>
          <span class="result-subtitle">{{ item.subtitle }}</span>
        </div>
        <span class="result-type">{{ getTypeLabel(item.item_type) }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.search-results {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 48px 20px;
  color: var(--color-text-tertiary);
  font-size: 14px;
}

.empty-icon {
  opacity: 0.4;
}

.loading-text {
  animation: pulse 1.5s ease-in-out infinite;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 0.5;
  }
  50% {
    opacity: 1;
  }
}

.results-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.result-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background 0.1s ease;
}

/* 只有键盘选中才高亮，不跟随鼠标 hover */
.result-item.selected {
  background: var(--color-accent);
  color: #ffffff;
}

.result-item.selected .result-subtitle {
  color: rgba(255, 255, 255, 0.75);
}

.result-item.selected .result-type {
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}

.result-item.selected .result-icon {
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}

/* 鼠标悬停显示轻微背景但不改变选中状态 */
.result-item:not(.selected):hover {
  background: var(--color-bg-secondary);
}

.result-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  flex-shrink: 0;
}

.result-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.result-title {
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.result-subtitle {
  font-size: 12px;
  color: var(--color-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.result-type {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-secondary);
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}
</style>
