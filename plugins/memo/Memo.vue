<!-- @author ixxxxoooo -->
<!-- 备忘录 — Typora 极简风格：左侧可折叠列表 + 右侧无干扰沉浸式书写 -->
<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import {
  FileText,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-vue-next';
import Turndown from 'turndown';
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { getMarkdownIt } from '@/composables/useMarkdown';
import { fasty } from '@/services/fasty-api';

const { t, locale } = useI18n();

/** 单条备忘录 */
interface MemoNote {
  id: string
  title: string
  content: string
  pinned: boolean
  updatedAt: number
}

// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const rawPluginData = inject<any>('pluginData');
const notes = ref<MemoNote[]>([]);
const activeId = ref<string | null>(null);
const searchQuery = ref('');

/** 保存状态与 3 秒自动保存调度 */
const saveStatus = ref<'saved' | 'saving' | 'unsaved'>('saved');
const lastSavedTime = ref<string>('');
const isDirty = ref(false);
const MEMO_BACKUP_STORAGE_KEY = 'fasty-memo-notes-backup-v1';

let autoSaveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let autoSaveHeartbeatTimer: ReturnType<typeof setInterval> | null = null;

/** 获取宿主注入的插件存储容器（兼容普通 reactive 对象与 Ref） */
// eslint-disable-next-line ts/no-explicit-any -- pluginData 动态存储容器返回类型
function getStorage(): Record<string, any> | null {
  if (!rawPluginData)
    return null;
  return ('value' in rawPluginData ? rawPluginData.value : rawPluginData) ?? null;
}

/** 侧边栏折叠状态与持久化 */
const SIDEBAR_COLLAPSED_KEY = 'fasty-memo-sidebar-collapsed';
const isSidebarCollapsed = ref(false);

try {
  const saved = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
  if (saved !== null) {
    isSidebarCollapsed.value = saved === 'true';
  }
}
catch {
  // 忽略存储异常
}

function toggleSidebar() {
  isSidebarCollapsed.value = !isSidebarCollapsed.value;
  try {
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(isSidebarCollapsed.value));
  }
  catch {
    // 忽略存储异常
  }
}

/** Markdown 渲染实例（统一使用 useMarkdown 提供的安全实例） */
const md = getMarkdownIt();

/** HTML → Markdown（WYSIWYG 编辑结果存回 markdown，兼容旧数据） */
const turndown = new Turndown({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });

/** 防止 setContent 触发 onUpdate 回写内容 */
let applyingExternal = false;

/** 渲染 markdown 为 HTML（供编辑器初始/切换展示） */
function renderMd(content: string): string {
  return content ? md.render(content) : '';
}

/** WYSIWYG 编辑器（Tiptap：支持 Markdown 快捷输入与快捷键，无需常驻工具栏） */
const editor = useEditor({
  content: '',
  extensions: [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
    }),
    Placeholder.configure({ placeholder: t('memo.contentPlaceholder') }),
  ],
  onUpdate: ({ editor: ed }) => syncFromEditor(ed),
});

/** 强制提取当前 Tiptap 编辑器最新内容同步至当前笔记（切换/失焦/关闭前必须调用） */
function flushCurrentEditorToNote() {
  if (applyingExternal || !editor.value)
    return;
  const note = activeNote.value;
  if (!note)
    return;
  try {
    const html = editor.value.getHTML();
    if (html !== undefined && html !== null) {
      note.content = turndown.turndown(html);
    }
  }
  catch {
    // 忽略转换异常
  }
}

/** 将当前选中笔记内容推入编辑器（切换笔记时） */
function applyNoteToEditor(note: MemoNote | null) {
  if (!note || !editor.value)
    return;
  applyingExternal = true;
  editor.value.commands.setContent(renderMd(note.content));
  applyingExternal = false;
}

/** 编辑器内容同步回当前笔记（存为 Markdown） */
function syncFromEditor(ed: { getHTML: () => string }) {
  if (applyingExternal)
    return;
  const note = activeNote.value;
  if (!note)
    return;
  note.content = turndown.turndown(ed.getHTML() || '');
  touchNote(note);
}

/** 选中笔记切换时同步编辑器内容 */
watch(activeId, () => applyNoteToEditor(activeNote.value));

/** 同步写入宿主 pluginData（供独立窗口分离与宿主响应式监听） */
function syncToStorage() {
  const storage = getStorage();
  if (storage) {
    storage.notes = JSON.parse(JSON.stringify(notes.value));
  }
}

/** 加载持久化数据（三级容灾：pluginData -> SQLite -> localStorage） */
async function loadData() {
  // 1. 优先从宿主 pluginData 中恢复
  const storage = getStorage();
  if (storage && Array.isArray(storage.notes) && storage.notes.length > 0) {
    notes.value = storage.notes;
    return;
  }

  // 2. 尝试从 SQLite 数据库直接读取
  try {
    const raw = await invoke<string | null>('db_get', { pluginId: 'memo', key: 'data' });
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.notes) && parsed.notes.length > 0) {
        notes.value = parsed.notes;
        syncToStorage();
        return;
      }
    }
  }
  catch {
    // 忽略
  }

  // 3. 尝试从 localStorage 灾备恢复
  try {
    const backup = localStorage.getItem(MEMO_BACKUP_STORAGE_KEY);
    if (backup) {
      const parsed = JSON.parse(backup);
      if (Array.isArray(parsed) && parsed.length > 0) {
        notes.value = parsed;
        syncToStorage();
      }
    }
  }
  catch {
    // 忽略
  }
}

/** 立即强刷盘持久化数据（直写 SQLite + localStorage + pluginData） */
async function saveDataNow() {
  // 1. 提取可能尚未同步的编辑器内容
  flushCurrentEditorToNote();
  if (activeNote.value) {
    activeNote.value.updatedAt = Date.now();
  }

  saveStatus.value = 'saving';
  const payload = JSON.parse(JSON.stringify(notes.value));

  // 2. 同步写入宿主 pluginData
  const storage = getStorage();
  if (storage) {
    storage.notes = payload;
  }

  // 3. 极速同步写入 localStorage（毫秒级本地灾备）
  try {
    localStorage.setItem(MEMO_BACKUP_STORAGE_KEY, JSON.stringify(payload));
  }
  catch {
    // 忽略存储超限等异常
  }

  // 4. 直写后端 SQLite 数据库
  try {
    await invoke('db_put', { pluginId: 'memo', key: 'data', value: JSON.stringify({ notes: payload }) });
  }
  catch {
    try {
      await fasty.db.put('data', JSON.stringify({ notes: payload }));
    }
    catch {
      // 忽略非 Tauri / 无权限情况
    }
  }

  isDirty.value = false;
  saveStatus.value = 'saved';
  const now = new Date();
  lastSavedTime.value = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/** 计划 3 秒自动保存（防抖） */
function scheduleAutoSave() {
  isDirty.value = true;
  saveStatus.value = 'unsaved';
  if (autoSaveDebounceTimer) {
    clearTimeout(autoSaveDebounceTimer);
  }
  autoSaveDebounceTimer = setTimeout(() => {
    void saveDataNow();
  }, 3000);
}

/** 深度监听备忘录变动，保持宿主响应式对象同步，并安排 3 秒自动保存 */
watch(
  notes,
  () => {
    syncToStorage();
    isDirty.value = true;
    saveStatus.value = 'unsaved';
    scheduleAutoSave();
  },
  { deep: true },
);

/** 当前选中的备忘录 */
const activeNote = computed(() => notes.value.find(n => n.id === activeId.value) ?? null);

/** 过滤并排序后的列表（置顶优先，再按更新时间倒序） */
/** 剥离常见 Markdown 标记，得到可读纯文本（供标题派生 / 列表预览） */
function stripMarkdown(text: string): string {
  let s = text;
  s = s.replace(/^#{1,6}\s+/gm, ''); // ATX 标题
  s = s.replace(/^>\s?/gm, ''); // 引用
  s = s.replace(/^[-*+]\s+/gm, ''); // 无序列表项
  s = s.replace(/^\d+\.\s+/gm, ''); // 有序列表项
  s = s.replace(/\*\*(.+?)\*\*/g, '$1'); // 粗体
  s = s.replace(/\*(.+?)\*/g, '$1'); // 斜体
  s = s.replace(/`(.+?)`/g, '$1'); // 行内代码
  s = s.replace(/\[(.+?)\]\(.*?\)/g, '$1'); // 链接
  s = s.replace(/!\[.*?\]\(.*?\)/g, ''); // 图片
  s = s.replace(/[#*`_~|>]/g, '').trim(); // 兜底剥残留符号
  return s;
}

/** 从正文提取默认标题（自动剥离 Markdown 符号） */
function deriveTitle(content: string): string {
  const line = content.split('\n').find(l => l.trim());
  const s = line ? stripMarkdown(line) : '';
  return s.slice(0, 40) || t('memo.untitled');
}

/** 获取列表项展示标题（优先用户输入的标题，其次正文首行摘要，最后兜底“无标题”） */
function getNoteDisplayTitle(note: MemoNote): string {
  const custom = note.title?.trim();
  if (custom)
    return custom;
  return deriveTitle(note.content) || t('memo.untitled');
}

/** 过滤并排序后的列表（置顶优先，再按更新时间倒序） */
const filteredNotes = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  let list = [...notes.value];
  if (q) {
    list = list.filter(
      n =>
        (n.title && n.title.toLowerCase().includes(q))
        || (n.content && n.content.toLowerCase().includes(q))
        || getNoteDisplayTitle(n).toLowerCase().includes(q),
    );
  }
  list.sort((a, b) => {
    if (a.pinned !== b.pinned)
      return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
  return list;
});

/** 统计当前正文字符数（去除多余空白字符） */
const contentLength = computed(() => {
  if (!activeNote.value?.content)
    return 0;
  return activeNote.value.content.replace(/\s+/g, '').length;
});

/** 格式化更新时间 */
function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const dateLocale = locale.value === 'zh-CN' ? 'zh-CN' : 'en-US';
  if (isToday) {
    return d.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(dateLocale, { month: '2-digit', day: '2-digit' });
}

/** 列表项预览（剥离 Markdown 后显示，避免符号干扰） */
function plainPreview(content: string): string {
  const s = stripMarkdown(content);
  return s || t('memo.noContent');
}

/** 新增备忘录 */
function addNote() {
  flushCurrentEditorToNote();
  const note: MemoNote = {
    id: `memo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: '',
    content: '',
    pinned: false,
    updatedAt: Date.now(),
  };
  notes.value.unshift(note);
  activeId.value = note.id;
  isDirty.value = true;
  void saveDataNow();
}

/** 删除备忘录 */
function deleteNote(id: string) {
  notes.value = notes.value.filter(n => n.id !== id);
  if (activeId.value === id) {
    activeId.value = filteredNotes.value[0]?.id ?? null;
  }
  isDirty.value = true;
  void saveDataNow();
}

/** 更新备忘录字段（允许标题完全删空，绝不强制覆盖回写） */
function touchNote(note: MemoNote) {
  note.updatedAt = Date.now();
  syncToStorage();
  scheduleAutoSave();
}

/** 选中备忘录（切换前先强制提交当前笔记内容并立即落盘，杜绝丢数据与覆写） */
function selectNote(id: string) {
  if (activeId.value === id)
    return;
  flushCurrentEditorToNote();
  if (isDirty.value) {
    void saveDataNow();
  }
  activeId.value = id;
}

/** 快捷键 Cmd+S / Ctrl+S 立即手动保存 */
function handleKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    e.stopPropagation();
    void saveDataNow();
  }
}

/** 窗口失焦时立即提交保存 */
function handleWindowBlur() {
  if (isDirty.value) {
    void saveDataNow();
  }
}

/** 页面可见性变更（隐藏或切换标签时立即提交） */
function handleVisibilityChange() {
  if (document.hidden && isDirty.value) {
    void saveDataNow();
  }
}

/** 页面卸载或关闭前极速备份并提交 */
function handleBeforeUnload() {
  flushCurrentEditorToNote();
  const payload = JSON.parse(JSON.stringify(notes.value));
  try {
    localStorage.setItem(MEMO_BACKUP_STORAGE_KEY, JSON.stringify(payload));
  }
  catch {
    // 忽略
  }
  void saveDataNow();
}

/** TTS 朗读状态 */
const isSpeaking = ref(false);

/** 朗读当前备忘录内容（剥离 Markdown 标记后朗读纯文本） */
async function speakNote() {
  const note = activeNote.value;
  if (!note || !note.content.trim())
    return;
  if (isSpeaking.value) {
    await fasty.tts.stop();
    isSpeaking.value = false;
    return;
  }
  try {
    isSpeaking.value = true;
    await fasty.tts.speak(stripMarkdown(note.content));
  }
  catch {
    // 忽略
  }
  finally {
    isSpeaking.value = false;
  }
}

onMounted(() => {
  void loadData();
  if (notes.value.length && !activeId.value) {
    activeId.value = filteredNotes.value[0]?.id ?? null;
  }

  // 3秒轮询心跳定时器（确保打字不间断时也能每 3 秒稳定保存一次）
  autoSaveHeartbeatTimer = setInterval(() => {
    if (isDirty.value) {
      void saveDataNow();
    }
  }, 3000);

  window.addEventListener('keydown', handleKeydown);
  window.addEventListener('blur', handleWindowBlur);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('beforeunload', handleBeforeUnload);
  window.addEventListener('pagehide', handleBeforeUnload);
});

/** 列表变化时确保选中项有效 */
watch(filteredNotes, (list) => {
  if (activeId.value && !list.some(n => n.id === activeId.value)) {
    activeId.value = list[0]?.id ?? null;
  }
});

onUnmounted(async () => {
  // 销毁 TipTap 编辑器实例，防止内存泄漏（AGENTS.md 第 12 节）
  editor.value?.destroy();

  if (autoSaveDebounceTimer) {
    clearTimeout(autoSaveDebounceTimer);
  }
  if (autoSaveHeartbeatTimer) {
    clearInterval(autoSaveHeartbeatTimer);
  }
  window.removeEventListener('keydown', handleKeydown);
  window.removeEventListener('blur', handleWindowBlur);
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  window.removeEventListener('beforeunload', handleBeforeUnload);
  window.removeEventListener('pagehide', handleBeforeUnload);

  // 卸载前强制提交
  flushCurrentEditorToNote();
  if (isDirty.value) {
    void saveDataNow();
  }

  if (isSpeaking.value) {
    await fasty.tts.stop().catch(() => {});
  }
});
</script>

<template>
  <div class="memo">
    <!-- 左侧列表（可折叠） -->
    <aside class="sidebar" :class="[{ collapsed: isSidebarCollapsed }]">
      <div class="sidebar-inner">
        <div class="sidebar-head">
          <div class="search-wrap">
            <Search :size="13" class="search-icon" />
            <input v-model="searchQuery" class="search-input" :placeholder="$t('memo.searchPlaceholder')">
          </div>
          <button class="ghost-btn" :title="$t('memo.addNew')" @click="addNote">
            <Plus :size="14" />
          </button>
          <button class="ghost-btn" :title="$t('memo.collapseSidebar')" @click="toggleSidebar">
            <PanelLeftClose :size="14" />
          </button>
        </div>

        <div class="note-list">
          <button
            v-for="note in filteredNotes"
            :key="note.id"
            class="note-item"
            :class="[{ active: note.id === activeId }]"
            @click="selectNote(note.id)"
          >
            <div class="note-item-top">
              <span class="note-title">{{ getNoteDisplayTitle(note) }}</span>
            </div>
            <span class="note-preview">{{ plainPreview(note.content) }}</span>
            <span class="note-time">{{ formatTime(note.updatedAt) }}</span>
          </button>
          <div v-if="!filteredNotes.length" class="empty-list">
            {{ searchQuery ? $t('memo.noMatch') : $t('memo.emptyHint') }}
          </div>
        </div>
      </div>
    </aside>

    <!-- 右侧沉浸式编辑区（Typora 风格） -->
    <main class="editor">
      <template v-if="activeNote">
        <!-- 极简顶部辅助栏（无格式工具栏） -->
        <header class="editor-top-bar">
          <div class="top-bar-left">
            <button
              v-if="isSidebarCollapsed"
              class="ghost-btn expand-btn"
              :title="$t('memo.expandSidebar')"
              @click="toggleSidebar"
            >
              <PanelLeftOpen :size="15" />
            </button>
          </div>

          <div class="top-bar-right">
            <button
              class="ghost-btn speak-btn"
              :class="{ speaking: isSpeaking }"
              :title="isSpeaking ? ($t('memo.stopSpeak') ?? '停止朗读') : ($t('memo.speak') ?? '朗读')"
              :disabled="!activeNote?.content.trim()"
              @click="speakNote"
            >
              <VolumeX v-if="isSpeaking" :size="14" />
              <Volume2 v-else :size="14" />
            </button>
            <button class="ghost-btn del-btn" :title="$t('common.delete')" @click="deleteNote(activeNote.id)">
              <Trash2 :size="14" />
            </button>
          </div>
        </header>

        <!-- 沉浸式纸张内容区 -->
        <div class="paper-scroll">
          <div class="paper-content">
            <input
              v-model="activeNote.title"
              class="doc-title-input"
              :placeholder="$t('memo.titlePlaceholder')"
              @input="touchNote(activeNote)"
              @blur="
                flushCurrentEditorToNote();
                if (isDirty) void saveDataNow();
              "
            >

            <div class="typora-editor">
              <EditorContent :editor="editor" class="wysiwyg-content" />
            </div>
          </div>
        </div>

        <!-- 极简底部状态栏 -->
        <footer class="editor-footer">
          <div class="footer-left">
            <div class="save-status-wrap" :title="$t('memo.manualSaveHint')">
              <span class="status-dot" :class="saveStatus" />
              <span v-if="saveStatus === 'saving'" class="status-text saving">
                <Loader2 :size="11" class="spin-icon" />
                {{ $t('memo.saving') }}
              </span>
              <span v-else-if="saveStatus === 'unsaved'" class="status-text unsaved">
                {{ $t('memo.unsaved') }}
              </span>
              <span v-else class="status-text saved">
                {{ lastSavedTime ? $t('memo.autoSavedAt', { time: lastSavedTime }) : $t('memo.saved') }}
              </span>
            </div>
          </div>
          <div class="footer-right">
            <span class="footer-stat">{{ $t('memo.wordsCount', { count: contentLength }) }}</span>
          </div>
        </footer>
      </template>

      <!-- 未选中任何备忘录时的空状态 -->
      <div v-else class="empty-editor">
        <button
          v-if="isSidebarCollapsed"
          class="ghost-btn expand-btn-floating"
          :title="$t('memo.expandSidebar')"
          @click="toggleSidebar"
        >
          <PanelLeftOpen :size="15" />
        </button>
        <FileText :size="36" class="empty-icon" />
        <p>{{ $t('memo.selectOrCreate') }}</p>
      </div>
    </main>
  </div>
</template>

<style scoped>
.memo {
  display: flex;
  height: 100%;
  overflow: hidden;
  background: var(--color-bg-primary);
}

/* ── 极简幽灵按钮 ── */
.ghost-btn {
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
  transition: all 0.15s ease;
  flex-shrink: 0;
}

.ghost-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.ghost-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.ghost-btn.del-btn:hover {
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
  color: var(--color-error);
}

.ghost-btn.speaking {
  color: var(--color-accent);
  animation: pulse 1s ease-in-out infinite;
}

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.4;
  }
}

/* ── 左侧列表（平滑收起/展开） ── */
.sidebar {
  width: 210px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
  transition:
    width 0.22s cubic-bezier(0.4, 0, 0.2, 1),
    opacity 0.2s ease,
    border-color 0.2s ease;
  overflow: hidden;
}

.sidebar.collapsed {
  width: 0;
  opacity: 0;
  pointer-events: none;
  border-right-color: transparent;
}

.sidebar-inner {
  width: 210px;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.sidebar-head {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--color-border-light);
}

.search-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-sm);
  min-width: 0;
  transition: border-color 0.15s ease;
}

.search-wrap:focus-within {
  border-color: var(--color-accent);
}

.search-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.search-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 11px;
  color: var(--color-text-primary);
  min-width: 0;
}

.search-input::placeholder {
  color: var(--color-text-tertiary);
}

.note-list {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.note-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition: background 0.12s ease;
}

.note-item:hover {
  background: var(--color-bg-tertiary);
}

.note-item.active {
  background: color-mix(in srgb, var(--color-accent) 10%, var(--color-bg-primary));
}

.note-item-top {
  display: flex;
  align-items: center;
  gap: 4px;
}

.note-title {
  flex: 1;
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.note-preview {
  font-size: 11px;
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.4;
}

.note-time {
  font-size: 10px;
  color: var(--color-text-tertiary);
  opacity: 0.8;
}

.empty-list {
  text-align: center;
  padding: 32px 8px;
  font-size: 11px;
  color: var(--color-text-tertiary);
}

/* ── 右侧沉浸式编辑区（Typora 风格） ── */
.editor {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
  background: var(--color-bg-primary);
}

.editor-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 38px;
  padding: 0 16px;
  flex-shrink: 0;
}

.top-bar-left,
.top-bar-right {
  display: flex;
  align-items: center;
  gap: 4px;
}

/* 沉浸式纸张滚动容器 */
.paper-scroll {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.paper-content {
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding: 12px 36px 48px;
  display: flex;
  flex-direction: column;
  flex: 1;
}

/* 无边框原生大标题 */
.doc-title-input {
  width: 100%;
  font-size: 24px;
  font-weight: 600;
  color: var(--color-text-primary);
  background: transparent;
  border: none;
  outline: none;
  padding: 4px 0 12px;
  margin-bottom: 8px;
  line-height: 1.3;
}

.doc-title-input::placeholder {
  color: var(--color-text-tertiary);
  opacity: 0.45;
}

/* Typora 风格正文排版 */
.typora-editor {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.wysiwyg-content {
  flex: 1;
}

.wysiwyg-content :deep(.ProseMirror) {
  min-height: 280px;
  font-size: 14px;
  line-height: 1.75;
  color: var(--color-text-primary);
  outline: none;
  word-break: break-word;
}

.wysiwyg-content :deep(.ProseMirror > *:first-child) {
  margin-top: 0;
}

.wysiwyg-content :deep(.ProseMirror > *:last-child) {
  margin-bottom: 0;
}

.wysiwyg-content :deep(.ProseMirror p.is-editor-empty:first-child::before) {
  content: attr(data-placeholder);
  float: left;
  height: 0;
  color: var(--color-text-tertiary);
  opacity: 0.5;
  pointer-events: none;
}

/* Typora 标题与文字排版 */
.wysiwyg-content :deep(.ProseMirror h1) {
  font-size: 1.65em;
  font-weight: 600;
  margin: 20px 0 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--color-border-light);
}

.wysiwyg-content :deep(.ProseMirror h2) {
  font-size: 1.35em;
  font-weight: 600;
  margin: 18px 0 8px;
}

.wysiwyg-content :deep(.ProseMirror h3) {
  font-size: 1.15em;
  font-weight: 600;
  margin: 14px 0 6px;
}

.wysiwyg-content :deep(.ProseMirror p) {
  margin: 8px 0;
}

.wysiwyg-content :deep(.ProseMirror ul),
.wysiwyg-content :deep(.ProseMirror ol) {
  padding-left: 24px;
  margin: 8px 0;
}

.wysiwyg-content :deep(.ProseMirror li) {
  margin: 4px 0;
}

.wysiwyg-content :deep(.ProseMirror blockquote) {
  border-left: 3.5px solid var(--color-accent);
  padding: 6px 14px;
  margin: 12px 0;
  color: var(--color-text-secondary);
  background: color-mix(in srgb, var(--color-accent) 4%, transparent);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}

.wysiwyg-content :deep(.ProseMirror code) {
  font-family: var(--font-mono);
  font-size: 0.88em;
  padding: 2px 6px;
  background: var(--color-bg-secondary);
  border-radius: var(--radius-sm);
  color: var(--color-accent);
}

.wysiwyg-content :deep(.ProseMirror pre) {
  padding: 14px 16px;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  overflow-x: auto;
  margin: 12px 0;
}

.wysiwyg-content :deep(.ProseMirror pre code) {
  background: transparent;
  padding: 0;
  color: inherit;
}

.wysiwyg-content :deep(.ProseMirror hr) {
  border: none;
  border-top: 1px solid var(--color-border-light);
  margin: 20px 0;
}

.wysiwyg-content :deep(.ProseMirror a) {
  color: var(--color-accent);
  text-decoration: none;
}

.wysiwyg-content :deep(.ProseMirror a:hover) {
  text-decoration: underline;
}

.wysiwyg-content :deep(.ProseMirror strong) {
  font-weight: 600;
}

.wysiwyg-content :deep(.ProseMirror del) {
  color: var(--color-text-tertiary);
}

/* ── 极简底部状态栏 ── */
.editor-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 26px;
  padding: 0 16px;
  flex-shrink: 0;
  border-top: 1px solid var(--color-border-subtle, rgba(128, 128, 128, 0.08));
}

.footer-left,
.footer-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.save-status-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: default;
  user-select: none;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  transition: all 0.2s ease;
  flex-shrink: 0;
}

.status-dot.saved {
  background-color: var(--color-success, #10b981);
  box-shadow: 0 0 4px rgba(16, 185, 129, 0.4);
}

.status-dot.saving {
  background-color: var(--color-accent, #3b82f6);
  box-shadow: 0 0 4px rgba(59, 130, 246, 0.4);
  animation: pulse 1s infinite ease-in-out;
}

.status-dot.unsaved {
  background-color: var(--color-warning, #f59e0b);
  box-shadow: 0 0 4px rgba(245, 158, 11, 0.4);
}

.status-text {
  font-size: 11px;
  color: var(--color-text-tertiary);
  transition: color 0.15s ease;
  display: flex;
  align-items: center;
  gap: 4px;
}

.status-text.unsaved {
  color: var(--color-warning, #f59e0b);
}

.status-text.saving {
  color: var(--color-accent, #3b82f6);
}

.spin-icon {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.footer-stat {
  font-size: 11px;
  color: var(--color-text-tertiary);
  opacity: 0.6;
  user-select: none;
}

/* ── 空状态 ── */
.empty-editor {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--color-text-tertiary);
  font-size: 12px;
  position: relative;
}

.expand-btn-floating {
  position: absolute;
  top: 10px;
  left: 12px;
}

.empty-icon {
  opacity: 0.35;
}
</style>
