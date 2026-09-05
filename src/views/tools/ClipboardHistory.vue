<!-- @author ygw -->
<!-- 剪贴板历史 — 分类查看、搜索、收藏、键盘导航、回车复制 -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick, inject } from 'vue';
import {
  Search,
  Copy,
  Trash2,
  Pin,
  PinOff,
  Eraser,
  Check,
  Star,
  StarOff,
  FileText,
  Image,
  File,
  ListFilter,
} from 'lucide-vue-next';
import {
  getClipboardHistory,
  getClipboardFavorites,
  searchClipboard,
  deleteClipboardEntry,
  clearClipboardHistory,
  toggleClipboardPin,
  toggleClipboardFavorite,
  writeToClipboard,
} from '@/services/tauri';
import { useKeyboard } from '@/composables/useKeyboard';
import { logger } from '@/utils/logger';
import type { ClipboardEntry, ClipboardCategory } from '@/types';

/** 插件数据共享 */
const pluginData = inject<Record<string, string>>('pluginData', {});

const entries = ref<ClipboardEntry[]>([]);
const searchQuery = ref('');
const selectedIndex = ref(0);
const isLoading = ref(false);
const copiedId = ref<number | null>(null);
const activeCategory = ref<ClipboardCategory>('all');

let copyTimer: ReturnType<typeof setTimeout> | null = null;
let searchTimer: ReturnType<typeof setTimeout> | null = null;
const itemRefs = ref<(HTMLElement | null)[]>([]);

/** 分类标签列表 */
const categories: { key: ClipboardCategory; label: string; icon: any }[] = [
  { key: 'all', label: '全部', icon: ListFilter },
  { key: 'text', label: '文本', icon: FileText },
  { key: 'image', label: '图片', icon: Image },
  { key: 'file', label: '文件', icon: File },
  { key: 'favorites', label: '收藏', icon: Star },
];

/** 同步搜索词到 pluginData */
watch(searchQuery, (val) => { pluginData.content = val; });

/** 当前展示的条目列表 */
const displayEntries = computed(() => entries.value);

/** 选中的条目 */
const selectedEntry = computed(() => displayEntries.value[selectedIndex.value] ?? null);

/**
 * 加载剪贴板数据
 */
async function loadEntries() {
  isLoading.value = true;
  try {
    if (searchQuery.value.trim()) {
      entries.value = await searchClipboard(searchQuery.value.trim());
    } else if (activeCategory.value === 'favorites') {
      entries.value = await getClipboardFavorites();
    } else {
      const typeFilter = activeCategory.value === 'all' ? undefined : activeCategory.value;
      entries.value = await getClipboardHistory(100, typeFilter);
    }
    selectedIndex.value = 0;
    logger.debug('clipboard', `加载 ${entries.value.length} 条记录`);
  } catch (e) {
    logger.error('clipboard', '加载剪贴板历史失败', e);
  } finally {
    isLoading.value = false;
  }
}

/**
 * 复制条目内容到系统剪贴板
 * @param entry 剪贴板条目
 */
async function copyEntry(entry: ClipboardEntry) {
  try {
    await writeToClipboard(entry.content);
    copiedId.value = entry.id;
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copiedId.value = null), 1500);
    logger.debug('clipboard', `已复制: ${entry.content.slice(0, 30)}...`);
  } catch (e) {
    logger.error('clipboard', '复制失败', e);
  }
}

/**
 * 删除条目
 * @param id 条目 ID
 */
async function deleteEntry(id: number) {
  try {
    await deleteClipboardEntry(id);
    entries.value = entries.value.filter((e) => e.id !== id);
    if (selectedIndex.value >= entries.value.length) {
      selectedIndex.value = Math.max(0, entries.value.length - 1);
    }
  } catch (e) {
    logger.error('clipboard', '删除失败', e);
  }
}

/** 清空全部历史 */
async function clearAll() {
  try {
    await clearClipboardHistory();
    await loadEntries();
  } catch (e) {
    logger.error('clipboard', '清空失败', e);
  }
}

/**
 * 切换置顶
 * @param id 条目 ID
 */
async function togglePin(id: number) {
  try {
    await toggleClipboardPin(id);
    const entry = entries.value.find((e) => e.id === id);
    if (entry) entry.is_pinned = !entry.is_pinned;
  } catch (e) {
    logger.error('clipboard', '切换置顶失败', e);
  }
}

/**
 * 切换收藏
 * @param id 条目 ID
 */
async function toggleFavorite(id: number) {
  try {
    await toggleClipboardFavorite(id);
    const entry = entries.value.find((e) => e.id === id);
    if (entry) entry.is_favorited = !entry.is_favorited;
  } catch (e) {
    logger.error('clipboard', '切换收藏失败', e);
  }
}

/**
 * 切换分类
 * @param category 分类标识
 */
function switchCategory(category: ClipboardCategory) {
  activeCategory.value = category;
  searchQuery.value = '';
  void loadEntries();
}

/**
 * 搜索防抖
 */
function handleSearchInput() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    void loadEntries();
  }, 200);
}

/** 选中项变化时滚动到可见区域 */
watch(selectedIndex, async () => {
  await nextTick();
  const el = itemRefs.value[selectedIndex.value];
  el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});

/**
 * 格式化时间显示
 * @param dateStr ISO 日期字符串
 * @returns 可读的时间文本
 */
function formatTime(dateStr: string): string {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  return date.toLocaleDateString('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * 截断长文本
 * @param text 文本内容
 * @param maxLen 最大长度
 * @returns 截断后的文本
 */
function truncate(text: string, maxLen = 120): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen) + '...';
}

/** 键盘快捷键 */
useKeyboard([
  {
    key: 'ArrowDown',
    fireInInput: true,
    handler: () => {
      if (selectedIndex.value < displayEntries.value.length - 1) {
        selectedIndex.value++;
      }
    },
  },
  {
    key: 'ArrowUp',
    fireInInput: true,
    handler: () => {
      if (selectedIndex.value > 0) {
        selectedIndex.value--;
      }
    },
  },
  {
    key: 'Enter',
    fireInInput: true,
    handler: () => {
      if (selectedEntry.value) {
        void copyEntry(selectedEntry.value);
      }
    },
  },
  {
    key: 'Delete',
    handler: () => {
      if (selectedEntry.value) {
        void deleteEntry(selectedEntry.value.id);
      }
    },
  },
  {
    key: 'f',
    meta: true,
    handler: () => {
      if (selectedEntry.value) {
        void toggleFavorite(selectedEntry.value.id);
      }
    },
    fireInInput: true,
  },
]);

/** 定时刷新列表（每 3 秒） */
let refreshTimer: ReturnType<typeof setInterval> | null = null;

onMounted(async () => {
  if (pluginData.content) {
    searchQuery.value = pluginData.content;
  }
  await loadEntries();
  refreshTimer = setInterval(() => {
    if (!searchQuery.value.trim()) {
      void loadEntries();
    }
  }, 3000);
});

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer);
  if (searchTimer) clearTimeout(searchTimer);
  if (refreshTimer) clearInterval(refreshTimer);
});
</script>

<template>
  <div class="clipboard-history">
    <!-- 工具栏：搜索 + 操作 -->
    <div class="toolbar">
      <div class="search-box">
        <Search :size="14" class="search-icon" />
        <input
          v-model="searchQuery"
          type="text"
          class="filter-input"
          placeholder="搜索剪贴板..."
          @input="handleSearchInput"
        />
      </div>
      <button
        class="tool-btn danger"
        :disabled="entries.length === 0"
        title="清空历史（保留置顶和收藏）"
        @click="clearAll"
      >
        <Eraser :size="15" />
      </button>
    </div>

    <!-- 分类标签栏 -->
    <div class="category-bar">
      <button
        v-for="cat in categories"
        :key="cat.key"
        :class="['category-tab', { active: activeCategory === cat.key }]"
        @click="switchCategory(cat.key)"
      >
        <component :is="cat.icon" :size="13" />
        <span>{{ cat.label }}</span>
      </button>
    </div>

    <!-- 加载中 -->
    <div v-if="isLoading && entries.length === 0" class="empty-state">加载中...</div>

    <!-- 空状态 -->
    <div v-else-if="displayEntries.length === 0" class="empty-state">
      <div class="empty-content">
        <p>{{ searchQuery ? '无匹配条目' : '暂无剪贴板历史' }}</p>
        <p v-if="!searchQuery" class="empty-hint">
          复制任意内容后将自动记录到这里
        </p>
      </div>
    </div>

    <!-- 条目列表 -->
    <ul v-else class="entry-list">
      <li
        v-for="(entry, index) in displayEntries"
        :key="entry.id"
        :ref="(el) => (itemRefs[index] = el as HTMLElement | null)"
        :class="['entry-item', {
          pinned: entry.is_pinned,
          favorited: entry.is_favorited,
          selected: index === selectedIndex,
        }]"
        @click="copyEntry(entry)"
        @mousedown.prevent
      >
        <!-- 内容区 -->
        <div class="entry-content">
          <p class="entry-text">{{ truncate(entry.content) }}</p>
          <div class="entry-meta">
            <span v-if="entry.is_favorited" class="entry-badge fav">
              <Star :size="10" /> 收藏
            </span>
            <span v-if="entry.is_pinned" class="entry-badge pin">
              <Pin :size="10" /> 置顶
            </span>
            <span class="entry-time">{{ formatTime(entry.created_at) }}</span>
            <span v-if="entry.content_type !== 'text'" class="entry-type-badge">
              {{ entry.content_type }}
            </span>
          </div>
        </div>

        <!-- 操作按钮 -->
        <div class="entry-actions">
          <button
            class="action-btn"
            :title="entry.is_favorited ? '取消收藏' : '收藏'"
            @click.stop="toggleFavorite(entry.id)"
          >
            <StarOff v-if="entry.is_favorited" :size="14" class="fav-icon" />
            <Star v-else :size="14" />
          </button>
          <button
            class="action-btn"
            :title="entry.is_pinned ? '取消置顶' : '置顶'"
            @click.stop="togglePin(entry.id)"
          >
            <PinOff v-if="entry.is_pinned" :size="14" />
            <Pin v-else :size="14" />
          </button>
          <button
            class="action-btn"
            title="复制"
            @click.stop="copyEntry(entry)"
          >
            <Check v-if="copiedId === entry.id" :size="14" class="copied-icon" />
            <Copy v-else :size="14" />
          </button>
          <button
            class="action-btn danger"
            title="删除"
            @click.stop="deleteEntry(entry.id)"
          >
            <Trash2 :size="14" />
          </button>
        </div>
      </li>
    </ul>

    <!-- 底部状态栏 -->
    <div class="status-bar">
      <span class="status-item">{{ displayEntries.length }} 条记录</span>
      <span class="status-hint">
        <kbd>↑↓</kbd> 导航
        <kbd>↵</kbd> 复制
        <kbd>⌘F</kbd> 收藏
        <kbd>⌫</kbd> 删除
      </span>
    </div>
  </div>
</template>

<style scoped>
.clipboard-history {
  display: flex;
  flex-direction: column;
  height: 100%;
}

/* 工具栏 */
.toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--color-border-light);
  flex-shrink: 0;
}

.search-box {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-md);
}

.search-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.filter-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 13px;
  color: var(--color-text-primary);
  user-select: text;
}

.tool-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 5px;
  min-width: 28px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
}

.tool-btn:hover:not(:disabled) {
  background: var(--color-bg-secondary);
}

.tool-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.tool-btn.danger {
  color: var(--color-error);
  border-color: var(--color-error);
}

/* 分类标签栏 */
.category-bar {
  display: flex;
  gap: 2px;
  padding: 4px 10px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
  overflow-x: auto;
}

.category-tab {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  font-size: 12px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.1s;
}

.category-tab:hover {
  color: var(--color-text-primary);
  background: var(--color-bg-tertiary);
}

.category-tab.active {
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  font-weight: 600;
}

/* 空状态 */
.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--color-text-tertiary);
  font-size: 14px;
}

.empty-content {
  text-align: center;
}

.empty-hint {
  margin-top: 8px;
  font-size: 12px;
}

/* 条目列表 */
.entry-list {
  list-style: none;
  flex: 1;
  overflow-y: auto;
}

.entry-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border-light);
  cursor: pointer;
  transition: background 0.1s ease;
}

.entry-item:hover {
  background: var(--color-bg-secondary);
}

.entry-item.selected {
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
}

.entry-item.pinned {
  border-left: 2px solid var(--color-accent);
}

.entry-item.favorited {
  border-left: 2px solid var(--color-warning);
}

.entry-content {
  flex: 1;
  min-width: 0;
}

.entry-text {
  font-size: 13px;
  color: var(--color-text-primary);
  line-height: 1.4;
  word-break: break-all;
  user-select: text;
  margin-bottom: 3px;
}

.entry-meta {
  display: flex;
  gap: 6px;
  font-size: 11px;
  color: var(--color-text-tertiary);
  align-items: center;
}

.entry-badge {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0 5px;
  border-radius: var(--radius-sm);
  font-size: 10px;
  font-weight: 500;
}

.entry-badge.fav {
  background: color-mix(in srgb, var(--color-warning) 12%, transparent);
  color: var(--color-warning);
}

.entry-badge.pin {
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  color: var(--color-accent);
}

.entry-type-badge {
  padding: 0 4px;
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
  font-size: 10px;
}

.entry-actions {
  display: flex;
  gap: 2px;
  opacity: 0;
  transition: opacity 0.1s ease;
  flex-shrink: 0;
}

.entry-item:hover .entry-actions,
.entry-item.selected .entry-actions {
  opacity: 1;
}

.action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.action-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.action-btn.danger:hover {
  color: var(--color-error);
}

.fav-icon {
  color: var(--color-warning);
}

.copied-icon {
  color: var(--color-success);
}

/* 底部状态栏 */
.status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 12px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  font-size: 11px;
  flex-shrink: 0;
}

.status-item {
  color: var(--color-text-tertiary);
}

.status-hint {
  display: flex;
  gap: 8px;
  color: var(--color-text-tertiary);
}

.status-hint kbd {
  display: inline-block;
  padding: 0 4px;
  font-size: 10px;
  font-family: var(--font-mono);
  background: var(--color-bg-tertiary);
  border-radius: 2px;
  border: 1px solid var(--color-border);
}
</style>
