<!-- @author ygw -->
<!-- 网页快开 — 收藏常用网页，快速搜索并打开 -->
<script setup lang="ts">
import { ref, computed, onMounted, inject, nextTick, type Ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { useRoute } from 'vue-router';
import { Plus, Trash2, ExternalLink, Star, Search, Edit3, Save, X, Globe, Check } from 'lucide-vue-next';
import { logger } from '@/utils/logger';

interface WebBookmark {
  id: string;
  name: string;
  url: string;
  icon: string;
  pinned: boolean;
  category: string;
  visits: number;
  createdAt: number;
}

const route = useRoute();
const pluginData = inject<Ref<Record<string, any>>>('pluginData');
const bookmarks = ref<WebBookmark[]>([]);
const query = ref('');
const showAdd = ref(false);
const editingId = ref<string | null>(null);
const newName = ref('');
const newUrl = ref('');
const newCategory = ref('常用');
const inputRef = ref<HTMLInputElement | null>(null);

const categories = computed(() => {
  const set = new Set(bookmarks.value.map(b => b.category));
  return Array.from(set).sort();
});

const filtered = computed(() => {
  let list = [...bookmarks.value];
  if (query.value.trim()) {
    const q = query.value.toLowerCase();
    list = list.filter(b => b.name.toLowerCase().includes(q) || b.url.toLowerCase().includes(q) || b.category.toLowerCase().includes(q));
  }
  list.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.visits - a.visits;
  });
  return list;
});

const groupedBookmarks = computed(() => {
  const map: Record<string, WebBookmark[]> = {};
  for (const b of filtered.value) {
    (map[b.category] ??= []).push(b);
  }
  return map;
});

function loadData() {
  if (pluginData?.value?.bookmarks) {
    bookmarks.value = pluginData.value.bookmarks;
  } else {
    /* 默认预置一些常用网址 */
    bookmarks.value = [
      { id: 'b1', name: 'Google', url: 'https://www.google.com', icon: '🔍', pinned: true, category: '搜索', visits: 0, createdAt: Date.now() },
      { id: 'b2', name: 'GitHub', url: 'https://github.com', icon: '🐙', pinned: true, category: '开发', visits: 0, createdAt: Date.now() },
      { id: 'b3', name: 'Stack Overflow', url: 'https://stackoverflow.com', icon: '📚', pinned: false, category: '开发', visits: 0, createdAt: Date.now() },
      { id: 'b4', name: '百度', url: 'https://www.baidu.com', icon: '🔎', pinned: false, category: '搜索', visits: 0, createdAt: Date.now() },
      { id: 'b5', name: 'bilibili', url: 'https://www.bilibili.com', icon: '📺', pinned: false, category: '娱乐', visits: 0, createdAt: Date.now() },
      { id: 'b6', name: 'ChatGPT', url: 'https://chat.openai.com', icon: '🤖', pinned: true, category: 'AI', visits: 0, createdAt: Date.now() },
    ];
    saveData();
  }
}
function saveData() {
  if (pluginData?.value) pluginData.value.bookmarks = bookmarks.value;
}

/** 打开网址 */
async function openUrl(bookmark: WebBookmark) {
  bookmark.visits++;
  saveData();
  try { await invoke('run_shell_command', { command: `open "${bookmark.url}"` }); } catch (e) { logger.error('web-launcher', '打开失败', e); }
}

/** 直接打开输入的 URL */
async function openDirectUrl(url: string) {
  if (!url.trim()) return;
  let finalUrl = url.trim();
  if (!finalUrl.startsWith('http')) finalUrl = 'https://' + finalUrl;
  try { await invoke('run_shell_command', { command: `open "${finalUrl}"` }); } catch {}
}

function addBookmark() {
  if (!newName.value.trim() || !newUrl.value.trim()) return;
  let url = newUrl.value.trim();
  if (!url.startsWith('http')) url = 'https://' + url;
  bookmarks.value.push({
    id: `bm-${Date.now()}`,
    name: newName.value.trim(),
    url,
    icon: '🌐',
    pinned: false,
    category: newCategory.value || '常用',
    visits: 0,
    createdAt: Date.now(),
  });
  newName.value = '';
  newUrl.value = '';
  showAdd.value = false;
  saveData();
}

function removeBookmark(id: string) {
  bookmarks.value = bookmarks.value.filter(b => b.id !== id);
  saveData();
}

function togglePin(b: WebBookmark) {
  b.pinned = !b.pinned;
  saveData();
}

function getFavicon(url: string): string {
  try {
    const u = new URL(url);
    return `https://www.google.com/s2/favicons?domain=${u.hostname}&sz=32`;
  } catch { return ''; }
}

onMounted(() => {
  loadData();
  const initialContent = route.query.initialContent;
  if (typeof initialContent === 'string' && initialContent.startsWith('http')) {
    void openDirectUrl(initialContent);
  }
});
</script>

<template>
  <div class="web-launcher">
    <!-- 搜索栏 -->
    <div class="search-bar">
      <Search :size="13" class="search-icon" />
      <input
        ref="inputRef"
        v-model="query"
        class="search-input"
        placeholder="搜索或输入网址..."
        @keydown.enter="query.startsWith('http') ? openDirectUrl(query) : undefined"
      />
      <button class="add-trigger" @click="showAdd = !showAdd" title="添加书签"><Plus :size="14" /></button>
    </div>

    <!-- 添加面板 -->
    <div v-if="showAdd" class="add-panel">
      <input v-model="newName" class="input" placeholder="名称" />
      <input v-model="newUrl" class="input" placeholder="网址 https://..." />
      <input v-model="newCategory" class="input" placeholder="分类" />
      <div class="add-actions">
        <button class="btn primary" @click="addBookmark" :disabled="!newName.trim() || !newUrl.trim()"><Plus :size="13" /> 添加</button>
        <button class="btn" @click="showAdd = false"><X :size="13" /> 取消</button>
      </div>
    </div>

    <!-- 书签列表 -->
    <div class="list">
      <template v-for="(items, cat) in groupedBookmarks" :key="cat">
        <div class="cat-head">{{ cat }}</div>
        <div v-for="b in items" :key="b.id" class="bm-item" @click="openUrl(b)">
          <img :src="getFavicon(b.url)" class="bm-favicon" @error="($event.target as HTMLImageElement).style.display='none'" />
          <Globe v-if="!getFavicon(b.url)" :size="14" class="bm-globe" />
          <div class="bm-info">
            <span class="bm-name">{{ b.name }}</span>
            <span class="bm-url">{{ b.url }}</span>
          </div>
          <Star v-if="b.pinned" :size="11" class="pin-star" />
          <div class="bm-actions">
            <button class="ibtn" @click.stop="togglePin(b)" :title="b.pinned ? '取消置顶' : '置顶'"><Star :size="11" /></button>
            <button class="ibtn del" @click.stop="removeBookmark(b.id)" title="删除"><Trash2 :size="11" /></button>
          </div>
        </div>
      </template>
      <div v-if="!filtered.length" class="empty">{{ query ? '未找到匹配的书签' : '添加一些常用网址吧！' }}</div>
    </div>
  </div>
</template>

<style scoped>
.web-launcher { display: flex; flex-direction: column; height: 100%; overflow: hidden; padding: 10px; gap: 8px; }
.search-bar { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-bg-primary); }
.search-bar:focus-within { border-color: var(--color-accent); }
.search-icon { color: var(--color-text-tertiary); flex-shrink: 0; }
.search-input { flex: 1; border: none; background: transparent; font-size: 12px; color: var(--color-text-primary); outline: none; }
.add-trigger { width: 24px; height: 24px; border: none; border-radius: 4px; background: transparent; color: var(--color-text-tertiary); cursor: pointer; display: flex; align-items: center; justify-content: center; }
.add-trigger:hover { background: var(--color-bg-tertiary); color: var(--color-accent); }
.add-panel { display: flex; flex-direction: column; gap: 6px; padding: 10px; background: var(--color-bg-tertiary); border-radius: var(--radius-md); }
.input { padding: 6px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); font-size: 12px; background: var(--color-bg-primary); color: var(--color-text-primary); outline: none; }
.input:focus { border-color: var(--color-accent); }
.add-actions { display: flex; gap: 6px; }
.btn { display: flex; align-items: center; gap: 4px; padding: 4px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-bg-primary); color: var(--color-text-secondary); font-size: 11px; cursor: pointer; }
.btn.primary { border-color: var(--color-accent); color: var(--color-accent); }
.btn:disabled { opacity: 0.4; cursor: not-allowed; }
.list { flex: 1; overflow-y: auto; }
.cat-head { font-size: 10px; font-weight: 600; color: var(--color-text-tertiary); padding: 8px 4px 3px; }
.bm-item { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border-radius: var(--radius-sm); cursor: pointer; transition: background 0.1s; }
.bm-item:hover { background: var(--color-bg-tertiary); }
.bm-favicon { width: 16px; height: 16px; border-radius: 2px; flex-shrink: 0; }
.bm-globe { color: var(--color-text-tertiary); flex-shrink: 0; }
.bm-info { flex: 1; display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.bm-name { font-size: 12px; font-weight: 500; color: var(--color-text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bm-url { font-size: 9px; color: var(--color-text-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pin-star { color: #f59e0b; flex-shrink: 0; }
.bm-actions { display: flex; gap: 2px; opacity: 0; transition: opacity 0.1s; }
.bm-item:hover .bm-actions { opacity: 1; }
.ibtn { width: 20px; height: 20px; border: none; border-radius: 3px; background: transparent; color: var(--color-text-tertiary); cursor: pointer; display: flex; align-items: center; justify-content: center; }
.ibtn:hover { background: var(--color-bg-secondary); }
.ibtn.del:hover { background: var(--color-error); color: #fff; }
.empty { text-align: center; padding: 30px; font-size: 12px; color: var(--color-text-tertiary); }
</style>
