<!-- @author ixxxxoooo -->
<!-- 搜索结果列表 — 高亮仅跟随键盘，鼠标点击直接选中 -->
<script setup lang="ts">
import type { Component } from 'vue';
import type { FileResult, SearchItem } from '@/types';
import { AppWindow, Search } from 'lucide-vue-next';
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import FileIcon from '@/components/common/FileIcon.vue';
import { getAppIcon } from '@/services/tauri';
import { cn } from '@/utils/cn';
import { logger } from '@/utils/logger';
import { getPluginIconComponent } from '@/utils/pluginIcons';

interface Props {
  results: SearchItem[]
  fileResults?: FileResult[]
  selectedIndex: number
  isLoading?: boolean
  emptyText?: string
  /** 可选分组标题（如「最近使用」） */
  sectionLabel?: string
  /** 插件 ID → 插件显示名称，用于在右侧展示命令来源 */
  pluginNames?: Record<string, string>
}

const props = withDefaults(defineProps<Props>(), {
  fileResults: () => [],
  isLoading: false,
  emptyText: '',
  sectionLabel: undefined,
  pluginNames: () => ({}),
});

const emit = defineEmits<{
  select: [index: number]
  activate: [item: SearchItem]
  activateFile: [file: FileResult]
  /** 滚动接近底部时触发（用于默认列表懒加载） */
  reachBottom: []
}>();

const { t } = useI18n();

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
  if (scrollTimer)
    clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    isScrolling.value = false;
  }, 1000);

  const el = event.target as HTMLElement;
  if (!el)
    return;
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - SCROLL_BOTTOM_THRESHOLD) {
    emit('reachBottom');
  }
}

onUnmounted(() => {
  if (scrollTimer)
    clearTimeout(scrollTimer);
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
 * 右侧标签：优先显示命令来源的插件名称，无法解析时回退到类型文案
 * @param item 搜索项
 */
function resolveItemLabel(item: SearchItem): string {
  if (item.plugin_id && (item.item_type === 'plugin' || item.item_type === 'web-quick')) {
    const name = props.pluginNames[item.plugin_id];
    if (name)
      return name;
  }
  return getTypeLabel(item.item_type);
}

/** 与 results 等长的右侧标签数组，避免在模板中反复调用函数 */
const itemLabels = computed(() => props.results.map(resolveItemLabel));

/**
 * 缩短路径显示
 * @param path 完整路径
 */
function shortenPath(path: string): string {
  if (path.length <= 40)
    return path;
  const parts = path.split('/');
  if (parts.length <= 3)
    return `…${path.slice(-37)}`;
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
    if (firstKey)
      next.delete(firstKey);
    else break;
  }
  iconCache.value = next;
}

/**
 * 处理图标加载队列中的下一个
 */
async function processIconQueue() {
  if (activeIconLoads >= MAX_CONCURRENT_ICON_LOADS || iconLoadQueue.length === 0)
    return;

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
  }
  catch (e: unknown) {
    logger.debug('searchResults', `加载应用图标失败: ${path}`, e);
  }
  finally {
    activeIconLoads--;
    void processIconQueue();
  }
}

/**
 * 延迟加载应用图标（带并发控制）
 * @param path 应用路径
 */
function loadAppIcon(path: string) {
  if (iconCache.value.has(path))
    return;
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
        if (++count >= 5)
          break;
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
  <div ref="listRef" :class="cn('search-results', { 'is-scrolling': isScrolling })" @scroll="handleScroll">
    <!-- 加载骨架：首帧无缓存时展示占位行，避免空白闪烁（原生 App 质感） -->
    <div
      v-if="isLoading && results.length === 0 && fileResults.length === 0"
      class="results-skeleton"
      aria-hidden="true"
    >
      <div v-for="n in 6" :key="n" class="skeleton-row">
        <div class="skeleton-icon" />
        <div class="skeleton-lines">
          <div class="skeleton-line w-60" />
          <div class="skeleton-line w-40" />
        </div>
      </div>
    </div>

    <!-- 空状态：仅在非加载且无结果时显示（保留旧结果避免闪烁） -->
    <div v-if="!isLoading && results.length === 0 && fileResults.length === 0" class="empty-state">
      <Search :size="32" class="empty-icon" />
      <span>{{ emptyText || $t('launcher.noMatch') }}</span>
    </div>

    <div v-if="sectionLabel && results.length > 0" class="section-label">
      {{ sectionLabel }}
    </div>

    <!-- 主结果列表（加载期间保留旧结果，避免闪烁） -->
    <ul v-if="results.length > 0" class="results-list">
      <li
        v-for="(item, index) in results"
        :key="item.id"
        :ref="(el) => (itemRefs[index] = el as HTMLElement | null)"
        v-memo="[
          index,
          index === selectedIndex,
          item.title,
          item.subtitle,
          item.icon,
          itemLabels[index],
          iconCache.get(item.subtitle),
        ]"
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
        >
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

        <!-- 右侧标签：来源插件名称（无法解析时显示类型） -->
        <span class="result-type" :title="itemLabels[index]">{{ itemLabels[index] }}</span>
      </li>
    </ul>

    <!-- 文件搜索结果（独立分组） -->
    <div v-if="fileResults.length > 0" class="file-section">
      <div class="file-section-header">
        {{ $t('searchResults.fileSection') }}
      </div>
      <ul class="file-list">
        <li v-for="file in fileResults" :key="file.path" class="file-item" @click="handleFileClick(file)">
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
@import './SearchResults.css';
</style>
