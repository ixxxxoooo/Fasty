<!-- @author ixxxxoooo -->
<!-- 搜索结果列表 — 高亮仅跟随键盘，鼠标点击直接选中 -->
<script setup lang="ts">
import { ref, shallowRef, watch, nextTick, onUnmounted, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import { AppWindow, Search } from 'lucide-vue-next';
import { cn } from '@/utils/cn';
import { getAppIcon } from '@/services/tauri';
import { getPluginIconComponent } from '@/utils/pluginIcons';
import FileIcon from '@/components/common/FileIcon.vue';
import type { FileResult, SearchItem } from '@/types';

interface Props {
  results: SearchItem[];
  fileResults?: FileResult[];
  selectedIndex: number;
  isLoading?: boolean;
  emptyText?: string;
  /** 可选分组标题（如「最近使用」） */
  sectionLabel?: string;
}

const { t } = useI18n();

const props = withDefaults(defineProps<Props>(), {
  fileResults: () => [],
  isLoading: false,
  emptyText: '',
  sectionLabel: undefined,
});

const emit = defineEmits<{
  select: [index: number];
  activate: [item: SearchItem];
  activateFile: [file: FileResult];
  /** 滚动接近底部时触发（用于默认列表懒加载） */
  reachBottom: [];
}>();

/** 距底部多少像素内视为触底 */
const SCROLL_BOTTOM_THRESHOLD = 60;

/** 正在滚动状态（用于自动隐藏/显示滚动条） */
const isScrolling = ref(false);
let scrollTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * 滚动接近底部时通知父组件加载更多，并更新滚动中状态
 * @param event 滚动事件
 */
function handleScroll(event: Event) {
  isScrolling.value = true;
  if (scrollTimer) clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    isScrolling.value = false;
  }, 1000);

  const el = event.target as HTMLElement;
  if (!el) return;
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - SCROLL_BOTTOM_THRESHOLD) {
    emit('reachBottom');
  }
}

onUnmounted(() => {
  if (scrollTimer) clearTimeout(scrollTimer);
});

const listRef = ref<HTMLElement | null>(null);
const itemRefs = ref<(HTMLElement | null)[]>([]);

/**
 * 应用图标 LRU 缓存（最多 100 个）
 * 使用 shallowRef + 整体替换，避免 Map.set 触发依赖此 ref 的所有组件重渲染
 */
const iconCache = shallowRef(new Map<string, string>());
const MAX_ICON_CACHE = 100;

/** 并发控制：最多同时加载 3 个图标，避免大量 IPC 导致卡顿 */
let activeIconLoads = 0;
const MAX_CONCURRENT_ICON_LOADS = 3;
const iconLoadQueue: string[] = [];

/**
 * 获取 Lucide 图标组件
 * @param iconName 图标名称
 */
function getLucideIcon(iconName: string): Component {
  return getPluginIconComponent(iconName);
}

/**
 * 获取类型标签文本
 * @param type 条目类型
 */
function getTypeLabel(type: SearchItem['item_type']): string {
  switch (type) {
    case 'plugin':
      return t('searchResults.typeLabels.plugin');
    case 'web-quick':
      return t('searchResults.typeLabels.web-quick');
    case 'setting':
      return t('searchResults.typeLabels.setting');
    case 'app':
      return t('searchResults.typeLabels.app');
    case 'file':
      return t('searchResults.typeLabels.file');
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
 * 写入图标缓存（LRU 策略，整体替换 Map 引用）
 * @param path 应用路径
 * @param base64 图标 base64 数据
 */
function setIconCache(path: string, base64: string) {
  const next = new Map(iconCache.value);
  next.delete(path);
  next.set(path, base64);
  while (next.size > MAX_ICON_CACHE) {
    const firstKey = next.keys().next().value;
    if (firstKey) next.delete(firstKey);
    else break;
  }
  iconCache.value = next;
}

/**
 * 处理图标加载队列中的下一个
 */
async function processIconQueue() {
  if (activeIconLoads >= MAX_CONCURRENT_ICON_LOADS || iconLoadQueue.length === 0) return;

  const path = iconLoadQueue.shift()!;
  if (iconCache.value.has(path)) {
    void processIconQueue();
    return;
  }

  activeIconLoads++;
  try {
    const base64 = await getAppIcon(path);
    if (base64) {
      setIconCache(path, base64);
    }
  } catch {
    // 图标加载失败时保持占位符
  } finally {
    activeIconLoads--;
    void processIconQueue();
  }
}

/**
 * 延迟加载应用图标（带并发控制）
 * @param path 应用路径
 */
function loadAppIcon(path: string) {
  if (iconCache.value.has(path)) return;
  if (!iconLoadQueue.includes(path)) {
    iconLoadQueue.push(path);
  }
  void processIconQueue();
}

/** 为应用结果预加载图标（限制数量，仅前 5 个） */
watch(
  () => props.results,
  (items) => {
    // 清空旧队列，优先加载当前结果的图标
    iconLoadQueue.length = 0;
    let count = 0;
    for (const item of items) {
      if (item.item_type === 'app' && item.subtitle) {
        loadAppIcon(item.subtitle);
        if (++count >= 5) break;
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
    el?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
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

/**
 * 鼠标点击文件 — 激活打开文件
 * @param file 文件项
 */
function handleFileClick(file: FileResult) {
  emit('activateFile', file);
}
</script>

<template>
  <div
    ref="listRef"
    :class="cn('search-results', { 'is-scrolling': isScrolling })"
    @scroll="handleScroll"
  >
    <!-- 空状态：仅在非加载且无结果时显示（保留旧结果避免闪烁） -->
    <div v-if="!isLoading && results.length === 0 && fileResults.length === 0" class="empty-state">
      <Search :size="32" class="empty-icon" />
      <span>{{ emptyText || $t('launcher.noMatch') }}</span>
    </div>

    <div v-if="sectionLabel && results.length > 0" class="section-label">{{ sectionLabel }}</div>

    <!-- 主结果列表（加载期间保留旧结果，避免闪烁） -->
    <ul v-if="results.length > 0" class="results-list">
      <li
        v-for="(item, index) in results"
        :key="item.id"
        :ref="(el) => (itemRefs[index] = el as HTMLElement | null)"
        :class="cn('result-item', { selected: index === selectedIndex })"
        @click="handleClick(item, index)"
      >
        <!-- 图标区域 -->
        <!-- 应用图标：原样展示，不包边框 -->
        <img
          v-if="item.item_type === 'app' && iconCache.has(item.subtitle)"
          :src="`data:image/png;base64,${iconCache.get(item.subtitle)}`"
          class="result-app-icon"
          alt=""
        />
        <div v-else-if="item.item_type === 'app'" class="result-app-icon-placeholder">
          <AppWindow :size="22" />
        </div>
        <!-- 文件图标：使用 VSCode 专属真实彩色 SVG 图标 -->
        <div v-else-if="item.item_type === 'file'" class="result-icon-wrap file-icon-wrap">
          <FileIcon :name="item.title" file-type="file" :size="20" />
        </div>
        <!-- 插件/设置图标：有背景框 -->
        <div v-else class="result-icon-wrap">
          <component :is="getLucideIcon(item.icon)" :size="20" class="result-icon" />
        </div>

        <!-- 内容区域：统一格式 — 名称在上，副标题/路径在下 -->
        <div class="result-content">
          <span class="result-title">{{ item.title }}</span>
          <span class="result-subtitle">{{ item.subtitle }}</span>
        </div>

        <!-- 右侧类型标签 -->
        <span class="result-type">{{ getTypeLabel(item.item_type) }}</span>
      </li>
    </ul>

    <!-- 文件搜索结果（独立分组） -->
    <div v-if="fileResults.length > 0" class="file-section">
      <div class="file-section-header">{{ $t('searchResults.fileSection') }}</div>
      <ul class="file-list">
        <li
          v-for="file in fileResults"
          :key="file.path"
          class="file-item"
          @click="handleFileClick(file)"
        >
          <div class="result-icon-wrap file-icon-wrap">
            <FileIcon :name="file.name" :file-type="file.file_type" :size="20" />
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
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
  transition: scrollbar-color 0.3s ease;
}

.search-results.is-scrolling,
.search-results:hover {
  scrollbar-color: rgba(140, 140, 140, 0.4) transparent;
}

/* WebKit 滚动条平滑自动隐藏 */
.search-results::-webkit-scrollbar {
  width: 6px;
}

.search-results::-webkit-scrollbar-track {
  background: transparent;
}

.search-results::-webkit-scrollbar-thumb {
  background: transparent;
  border-radius: 9999px;
  transition: background-color 0.3s ease;
}

.search-results.is-scrolling::-webkit-scrollbar-thumb,
.search-results:hover::-webkit-scrollbar-thumb {
  background: rgba(140, 140, 140, 0.4);
}

.search-results::-webkit-scrollbar-thumb:hover {
  background: rgba(140, 140, 140, 0.7);
}

.section-label {
  padding: 4px 8px 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-text-tertiary);
  letter-spacing: 0.02em;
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

.result-item.selected .result-icon-wrap {
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}

/* 鼠标悬停显示轻微背景但不改变选中状态 */
.result-item:not(.selected):hover {
  background: var(--color-bg-secondary);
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

/* 应用图标：原样展示，不包边框 */
.result-app-icon {
  width: 32px;
  height: 32px;
  object-fit: contain;
  flex-shrink: 0;
}

/* 应用图标占位（加载前） */
.result-app-icon-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  color: var(--color-text-tertiary);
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

/* 应用图标占位符选中状态 */
.result-item.selected .result-app-icon-placeholder {
  color: rgba(255, 255, 255, 0.7);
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
  cursor: pointer;
  transition: background 0.1s ease;
}

.file-item:hover {
  background: var(--color-bg-secondary);
}

.file-icon-wrap {
  background: var(--color-bg-tertiary);
}
</style>
