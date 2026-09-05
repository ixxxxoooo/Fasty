<!-- @author ygw -->
<!-- 剪贴板历史工具 — 浏览、搜索、复制、删除剪贴板记录 -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import {
  Search,
  Copy,
  Trash2,
  Pin,
  PinOff,
  Eraser,
  ClipboardPaste,
  Plus,
  Check,
} from 'lucide-vue-next';
import {
  getClipboardHistory,
  addClipboardEntry,
  deleteClipboardEntry,
  clearClipboardHistory,
  toggleClipboardPin,
} from '@/services/tauri';
import { useSettingsStore } from '@/stores/settings';
import type { ClipboardEntry } from '@/types';

const settingsStore = useSettingsStore();

const entries = ref<ClipboardEntry[]>([]);
const filterQuery = ref('');
const isLoading = ref(false);
const copiedId = ref<number | null>(null);
const pasteInput = ref('');
const showPasteBox = ref(false);
const actionError = ref<string | null>(null);

let copyTimer: ReturnType<typeof setTimeout> | null = null;

/** 过滤后的条目列表（置顶优先） */
const filteredEntries = computed(() => {
  const q = filterQuery.value.trim().toLowerCase();
  const list = [...entries.value];
  list.sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    const ta = new Date(a.created_at).getTime();
    const tb = new Date(b.created_at).getTime();
    if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
    if (Number.isNaN(ta)) return 1;
    if (Number.isNaN(tb)) return -1;
    return tb - ta;
  });
  if (!q) return list;
  return list.filter(
    (e) =>
      e.content.toLowerCase().includes(q) ||
      e.source_app?.toLowerCase().includes(q),
  );
});

/** 加载剪贴板历史 */
async function loadHistory() {
  isLoading.value = true;
  actionError.value = null;
  try {
    entries.value = await getClipboardHistory(settingsStore.clipboardLimit);
  } catch (e) {
    console.error('加载剪贴板历史失败:', e);
    actionError.value = '加载剪贴板历史失败';
  } finally {
    isLoading.value = false;
  }
}

/**
 * 从系统剪贴板粘贴到历史
 */
async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText();
    if (text && text.trim()) {
      await addClipboardEntry(text.trim(), 'text');
      await loadHistory();
    }
  } catch (e) {
    console.error('读取剪贴板失败:', e);
    actionError.value = '读取剪贴板失败';
  }
}

/**
 * 手动添加文本到剪贴板历史
 */
async function addManualEntry() {
  const text = pasteInput.value.trim();
  if (!text) return;
  try {
    await addClipboardEntry(text, 'text');
    pasteInput.value = '';
    showPasteBox.value = false;
    await loadHistory();
  } catch (e) {
    console.error('添加剪贴板条目失败:', e);
    actionError.value = '添加失败，请重试';
  }
}

/**
 * 复制条目内容到系统剪贴板
 * @param entry 剪贴板条目
 */
async function copyEntry(entry: ClipboardEntry) {
  try {
    await navigator.clipboard.writeText(entry.content);
  } catch {
    return;
  }
  copiedId.value = entry.id;
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => (copiedId.value = null), 1500);
}

/**
 * 删除条目
 * @param id 条目 ID
 */
async function deleteEntry(id: number) {
  try {
    await deleteClipboardEntry(id);
    entries.value = entries.value.filter((e) => e.id !== id);
  } catch (e) {
    console.error('删除剪贴板条目失败:', e);
    actionError.value = '删除失败，请重试';
  }
}

/** 清空全部历史 */
async function clearAll() {
  try {
    await clearClipboardHistory();
    await loadHistory();
  } catch (e) {
    console.error('清空剪贴板历史失败:', e);
    actionError.value = '清空失败，请重试';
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
    console.error('切换置顶失败:', e);
    actionError.value = '操作失败，请重试';
  }
}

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

onMounted(async () => {
  if (!settingsStore.isLoaded) {
    await settingsStore.loadSettings();
  }
  await loadHistory();
});

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<template>
  <div class="clipboard-history">
    <div class="toolbar">
      <div class="search-box">
        <Search :size="14" class="search-icon" />
        <input
          v-model="filterQuery"
          type="text"
          class="filter-input"
          placeholder="搜索剪贴板历史..."
        />
      </div>
      <button class="tool-btn" title="从系统剪贴板粘贴" @click="pasteFromClipboard">
        <ClipboardPaste :size="15" />
      </button>
      <button class="tool-btn" title="手动添加" @click="showPasteBox = !showPasteBox">
        <Plus :size="15" />
      </button>
      <button
        class="tool-btn danger"
        :disabled="entries.length === 0"
        title="清空全部历史"
        @click="clearAll"
      >
        <Eraser :size="15" />
      </button>
    </div>

    <!-- 手动添加输入框 -->
    <div v-if="showPasteBox" class="paste-box">
      <textarea
        v-model="pasteInput"
        class="paste-textarea"
        placeholder="输入要添加的文本..."
        rows="2"
      />
      <div class="paste-actions">
        <button class="tool-btn accent" @click="addManualEntry" :disabled="!pasteInput.trim()">
          添加
        </button>
        <button class="tool-btn" @click="showPasteBox = false">取消</button>
      </div>
    </div>

    <div v-if="actionError" class="error-bar">{{ actionError }}</div>

    <div v-if="isLoading" class="empty-state">加载中...</div>

    <div v-else-if="filteredEntries.length === 0" class="empty-state">
      <div class="empty-content">
        <p>{{ filterQuery ? '无匹配条目' : '暂无剪贴板历史' }}</p>
        <p v-if="!filterQuery" class="empty-hint">
          点击上方「粘贴」按钮可将剪贴板内容添加到历史记录
        </p>
      </div>
    </div>

    <ul v-else class="entry-list">
      <li
        v-for="entry in filteredEntries"
        :key="entry.id"
        :class="['entry-item', { pinned: entry.is_pinned }]"
        @click="copyEntry(entry)"
      >
        <div class="entry-content">
          <p class="entry-text">{{ truncate(entry.content) }}</p>
          <div class="entry-meta">
            <span v-if="entry.source_app" class="entry-source">
              {{ entry.source_app }}
            </span>
            <span class="entry-time">{{ formatTime(entry.created_at) }}</span>
            <span v-if="entry.content_type !== 'text'" class="entry-type">
              {{ entry.content_type }}
            </span>
          </div>
        </div>
        <div class="entry-actions">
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
  </div>
</template>

<style scoped>
.clipboard-history {
  display: flex;
  flex-direction: column;
  height: 100%;
}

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
  gap: 4px;
  padding: 5px;
  min-width: 28px;
  border: 1px solid var(--color-border);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  white-space: nowrap;
}

.tool-btn:hover:not(:disabled) {
  background: var(--color-bg-secondary);
}

.tool-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.tool-btn.accent {
  background: var(--color-accent);
  color: #ffffff;
  border-color: var(--color-accent);
}

.tool-btn.danger {
  color: var(--color-error);
  border-color: var(--color-error);
}

.paste-box {
  padding: 6px 10px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.paste-textarea {
  width: 100%;
  padding: 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 13px;
  font-family: var(--font-mono);
  resize: vertical;
  user-select: text;
}

.paste-textarea:focus {
  outline: none;
  border-color: var(--color-accent);
}

.paste-actions {
  display: flex;
  gap: 6px;
}

.error-bar {
  padding: 6px 12px;
  background: color-mix(in srgb, var(--color-error) 10%, transparent);
  color: var(--color-error);
  font-size: 12px;
  border-bottom: 1px solid var(--color-border-light);
}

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
  color: var(--color-text-tertiary);
}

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

.entry-item.pinned {
  background: color-mix(in srgb, var(--color-accent) 5%, transparent);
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
  gap: 8px;
  font-size: 11px;
  color: var(--color-text-tertiary);
}

.entry-source {
  color: var(--color-text-secondary);
}

.entry-type {
  padding: 0 4px;
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
}

.entry-actions {
  display: flex;
  gap: 2px;
  opacity: 0;
  transition: opacity 0.1s ease;
  flex-shrink: 0;
}

.entry-item:hover .entry-actions {
  opacity: 1;
}

.action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  position: relative;
}

.action-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.action-btn.danger:hover {
  color: var(--color-error);
}

.copied-icon {
  color: var(--color-success);
}
</style>