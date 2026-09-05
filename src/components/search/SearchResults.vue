<!-- @author ygw -->
<!-- 搜索结果列表 — 高亮仅跟随键盘，鼠标点击直接选中 -->
<script setup lang="ts">
import { ref, watch, nextTick, type Component } from 'vue';
import {
  AppWindow,
  Braces,
  Clock,
  Calculator,
  Clipboard,
  Settings,
  Command,
  Search,
  Puzzle,
  Wrench,
  File,
  Folder,
} from 'lucide-vue-next';
import { cn } from '@/utils/cn';
import { formatShortcut } from '@/composables/useKeyboard';
import { getAppIcon } from '@/services/tauri';
import type { FileResult, SearchItem } from '@/types';

interface Props {
  results: SearchItem[];
  fileResults?: FileResult[];
  selectedIndex: number;
  isLoading?: boolean;
  emptyText?: string;
}

const props = withDefaults(defineProps<Props>(), {
  fileResults: () => [],
  isLoading: false,
  emptyText: '未找到匹配项',
});

const emit = defineEmits<{
  select: [index: number];
  activate: [item: SearchItem];
}>();

const listRef = ref<HTMLElement | null>(null);
const itemRefs = ref<(HTMLElement | null)[]>([]);

/** 应用图标 LRU 缓存（最多 100 个） */
const iconCache = ref(new Map<string, string>());
const MAX_ICON_CACHE = 100;

/** 图标名称到组件的映射 */
const iconMap: Record<string, Component> = {
  braces: Braces,
  clock: Clock,
  calculator: Calculator,
  clipboard: Clipboard,
  'clipboard-list': Clipboard,
  settings: Settings,
  command: Command,
  search: Search,
  tool: Wrench,
  plugin: Puzzle,
  app: AppWindow,
};

/**
 * 获取 Lucide 图标组件
 * @param iconName 图标名称
 */
function getLucideIcon(iconName: string): Component {
  return iconMap[iconName] ?? Wrench;
}

/**
 * 获取类型标签文本
 * @param type 条目类型
 */
function getTypeLabel(type: SearchItem['item_type']): string {
  switch (type) {
    case 'plugin':
      return '插件';
    case 'setting':
      return '设置';
    case 'app':
      return '应用';
    case 'file':
      return '文件';
    default:
      return type;
  }
}

/**
 * 缩短路径显示
 * @param path 完整路径
 */
function shortenPath(path: string): string {
  if (path.length <= 40) return path;
  const parts = path.split('/');
  if (parts.length <= 3) return `…${path.slice(-37)}`;
  return `…/${parts.slice(-2).join('/')}`;
}

/**
 * 写入图标缓存（LRU 策略）
 * @param path 应用路径
 * @param base64 图标 base64 数据
 */
function setIconCache(path: string, base64: string) {
  const cache = iconCache.value;
  if (cache.has(path)) {
    cache.delete(path);
  }
  cache.set(path, base64);
  while (cache.size > MAX_ICON_CACHE) {
    const firstKey = cache.keys().next().value;
    if (firstKey) cache.delete(firstKey);
    else break;
  }
}

/**
 * 延迟加载应用图标
 * @param path 应用路径
 */
async function loadAppIcon(path: string) {
  if (iconCache.value.has(path)) return;
  try {
    const base64 = await getAppIcon(path);
    if (base64) {
      setIconCache(path, base64);
    }
  } catch {
    // 图标加载失败时保持占位符
  }
}

/** 为应用结果预加载图标 */
watch(
  () => props.results,
  (items) => {
    for (const item of items) {
      if (item.item_type === 'app' && item.subtitle) {
        void loadAppIcon(item.subtitle);
      }
    }
  },
  { immediate: true },
);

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
    <div v-else-if="results.length === 0 && fileResults.length === 0" class="empty-state">
      <Search :size="32" class="empty-icon" />
      <span>{{ emptyText }}</span>
    </div>

    <!-- 主结果列表 -->
    <ul v-if="results.length > 0" class="results-list">
      <li
        v-for="(item, index) in results"
        :key="item.id"
        :ref="(el) => (itemRefs[index] = el as HTMLElement | null)"
        :class="cn('result-item', { selected: index === selectedIndex })"
        @click="handleClick(item, index)"
      >
        <!-- 快捷键序号 -->
        <span v-if="index < 9" class="result-index">{{ formatShortcut('meta') }}{{ index + 1 }}</span>

        <!-- 图标区域 -->
        <div class="result-icon-wrap">
          <!-- 应用图标 -->
          <img
            v-if="item.item_type === 'app' && iconCache.has(item.subtitle)"
            :src="`data:image/png;base64,${iconCache.get(item.subtitle)}`"
            class="result-icon-img"
            alt=""
          />
          <AppWindow
            v-else-if="item.item_type === 'app'"
            :size="20"
            class="result-icon"
          />
          <!-- 插件/设置图标 -->
          <component
            v-else
            :is="getLucideIcon(item.icon)"
            :size="20"
            class="result-icon"
          />
        </div>

        <!-- 内容区域 -->
        <div class="result-content">
          <span class="result-title">{{ item.title }}</span>
          <!-- 非应用类型显示副标题 -->
          <span v-if="item.item_type !== 'app'" class="result-subtitle">{{ item.subtitle }}</span>
        </div>

        <!-- 应用类型右侧显示路径，其他显示类型标签 -->
        <span v-if="item.item_type === 'app'" class="result-path" :title="item.subtitle">
          {{ shortenPath(item.subtitle) }}
        </span>
        <span v-else class="result-type">{{ getTypeLabel(item.item_type) }}</span>
      </li>
    </ul>

    <!-- 文件搜索结果（独立分组） -->
    <div v-if="fileResults.length > 0" class="file-section">
      <div class="file-section-header">文件</div>
      <ul class="file-list">
        <li v-for="file in fileResults" :key="file.path" class="file-item">
          <div class="result-icon-wrap">
            <Folder v-if="file.file_type === 'folder'" :size="18" class="result-icon" />
            <File v-else :size="18" class="result-icon" />
          </div>
          <div class="result-content">
            <span class="result-title">{{ file.name }}</span>
            <span class="result-subtitle" :title="file.path">{{ shortenPath(file.path) }}</span>
          </div>
        </li>
      </ul>
    </div>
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
  gap: 10px;
  padding: 7px 12px;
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

.result-item.selected .result-path {
  color: rgba(255, 255, 255, 0.75);
}

.result-item.selected .result-icon-wrap {
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}

.result-item.selected .result-index {
  color: rgba(255, 255, 255, 0.7);
}

/* 鼠标悬停显示轻微背景但不改变选中状态 */
.result-item:not(.selected):hover {
  background: var(--color-bg-secondary);
}

.result-index {
  font-size: 10px;
  font-family: var(--font-mono);
  color: var(--color-text-tertiary);
  min-width: 28px;
  flex-shrink: 0;
  text-align: center;
}

.result-icon-wrap {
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

.result-icon {
  flex-shrink: 0;
}

.result-icon-img {
  width: 24px;
  height: 24px;
  border-radius: var(--radius-sm);
  object-fit: contain;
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

.result-path {
  font-size: 11px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
  max-width: 160px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 文件分组 */
.file-section {
  margin-top: 8px;
  border-top: 1px solid var(--color-border-light);
  padding-top: 8px;
}

.file-section-header {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  padding: 4px 12px 6px;
}

.file-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.file-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 12px;
  border-radius: var(--radius-md);
  cursor: default;
}

.file-item:hover {
  background: var(--color-bg-secondary);
}
</style>
