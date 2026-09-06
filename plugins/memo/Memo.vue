<!-- @author ixxxxoooo -->
<!-- 备忘录 — 左侧列表 + 右侧编辑，支持置顶、搜索 -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, inject, watch, nextTick, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Plus, Trash2, Pin, Search, FileText, Volume2, VolumeX,
  Bold, Italic, Strikethrough, Heading1, Heading2, Heading3,
  List, ListOrdered, Quote, Code2, Undo2, Redo2, FileCode2,
} from 'lucide-vue-next';
import MarkdownIt from 'markdown-it';
import { useEditor, EditorContent } from '@tiptap/vue-3';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Turndown from 'turndown';
import { fasty } from '@/services/fasty-api';

const { t, locale } = useI18n();

/** 单条备忘录 */
interface MemoNote {
  id: string;
  title: string;
  content: string;
  pinned: boolean;
  updatedAt: number;
}

const pluginData = inject<Ref<Record<string, any>>>('pluginData');
const notes = ref<MemoNote[]>([]);
const activeId = ref<string | null>(null);
const searchQuery = ref('');

/** Markdown 渲染实例（markdown → HTML 填入 WYSIWYG 编辑器） */
const md = new MarkdownIt({ html: true, linkify: true, typographer: true, breaks: true });

/** HTML → Markdown（WYSIWYG 编辑结果存回 markdown，兼容旧数据） */
const turndown = new Turndown({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });

/** 编辑模式：wysiwyg 所见即所得 / markdown 源码 */
const editMode = ref<'wysiwyg' | 'markdown'>('wysiwyg');

/** 防止 setContent 触发 onUpdate 回写内容 */
let applyingExternal = false;

/** 渲染 markdown 为 HTML（供编辑器初始/切换展示） */
function renderMd(content: string): string {
  return content ? md.render(content) : '';
}

/** WYSIWYG 编辑器（Tiptap） */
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

/** 将当前选中笔记内容推入编辑器（切换笔记 / 切回 WYSIWYG 时） */
function applyNoteToEditor(note: MemoNote | null) {
  if (!note || !editor.value) return;
  applyingExternal = true;
  editor.value.commands.setContent(renderMd(note.content));
  applyingExternal = false;
}

/** 编辑器内容同步回当前笔记（存为 Markdown） */
function syncFromEditor(ed: { getHTML: () => string }) {
  if (applyingExternal) return;
  const note = activeNote.value;
  if (!note) return;
  note.content = turndown.turndown(ed.getHTML() || '');
  touchNote(note);
}

/** 切换 WYSIWYG / Markdown 源码模式 */
function toggleEditMode() {
  if (editMode.value === 'wysiwyg') {
    editMode.value = 'markdown';
  } else {
    editMode.value = 'wysiwyg';
    nextTick(() => applyNoteToEditor(activeNote.value));
  }
}

/** 选中笔记切换时同步编辑器内容 */
watch(activeId, () => applyNoteToEditor(activeNote.value));

/** 加载持久化数据 */
function loadData() {
  if (pluginData?.value?.notes) {
    notes.value = pluginData.value.notes;
  }
}

/** 保存到 pluginData */
function saveData() {
  if (pluginData?.value) {
    pluginData.value.notes = notes.value;
  }
}

/** 当前选中的备忘录 */
const activeNote = computed(() => notes.value.find(n => n.id === activeId.value) ?? null);

/** 过滤并排序后的列表（置顶优先，再按更新时间倒序） */
const filteredNotes = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  let list = [...notes.value];
  if (q) {
    list = list.filter(n =>
      n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q),
    );
  }
  list.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
  return list;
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

/** 剥离常见 Markdown 标记，得到可读纯文本（供标题派生 / 列表预览） */
function stripMarkdown(text: string): string {
  let s = text;
  s = s.replace(/^#{1,6}\s+/gm, '');          // ATX 标题
  s = s.replace(/^>\s?/gm, '');               // 引用
  s = s.replace(/^[-*+]\s+/gm, '');           // 无序列表项
  s = s.replace(/^\d+\.\s+/gm, '');           // 有序列表项
  s = s.replace(/\*\*(.+?)\*\*/g, '$1');      // 粗体
  s = s.replace(/\*(.+?)\*/g, '$1');          // 斜体
  s = s.replace(/`(.+?)`/g, '$1');            // 行内代码
  s = s.replace(/\[(.+?)\]\(.*?\)/g, '$1');   // 链接
  s = s.replace(/!\[.*?\]\(.*?\)/g, '');      // 图片
  s = s.replace(/[#*`_~|>]/g, '').trim();     // 兜底剥残留符号
  return s;
}

/** 从正文提取默认标题（自动剥离 Markdown 符号） */
function deriveTitle(content: string): string {
  const line = content.split('\n').find(l => l.trim());
  const s = line ? stripMarkdown(line) : '';
  return s.slice(0, 40) || t('memo.untitled');
}

/** 列表项预览（剥离 Markdown 后显示，避免符号干扰） */
function plainPreview(content: string): string {
  const s = stripMarkdown(content);
  return s || t('memo.noContent');
}

/** 新增备忘录 */
function addNote() {
  const note: MemoNote = {
    id: `memo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: t('memo.untitled'),
    content: '',
    pinned: false,
    updatedAt: Date.now(),
  };
  notes.value.unshift(note);
  activeId.value = note.id;
  saveData();
}

/** 删除备忘录 */
function deleteNote(id: string) {
  notes.value = notes.value.filter(n => n.id !== id);
  if (activeId.value === id) {
    activeId.value = filteredNotes.value[0]?.id ?? null;
  }
  saveData();
}

/** 切换置顶 */
function togglePin(note: MemoNote) {
  note.pinned = !note.pinned;
  note.updatedAt = Date.now();
  saveData();
}

/** 更新备忘录字段 */
function touchNote(note: MemoNote) {
  note.updatedAt = Date.now();
  if (!note.title.trim()) {
    note.title = deriveTitle(note.content);
  }
  saveData();
}

/** 选中备忘录 */
function selectNote(id: string) {
  activeId.value = id;
}

/** TTS 朗读状态 */
const isSpeaking = ref(false);

/** 朗读当前备忘录内容（剥离 Markdown 标记后朗读纯文本） */
async function speakNote() {
  const note = activeNote.value;
  if (!note || !note.content.trim()) return;
  if (isSpeaking.value) {
    await fasty.tts.stop();
    isSpeaking.value = false;
    return;
  }
  try {
    isSpeaking.value = true;
    await fasty.tts.speak(stripMarkdown(note.content));
  } catch {
    // 忽略
  } finally {
    isSpeaking.value = false;
  }
}

onMounted(() => {
  loadData();
  if (notes.value.length && !activeId.value) {
    activeId.value = filteredNotes.value[0]?.id ?? null;
  }
});

/** 列表变化时确保选中项有效 */
watch(filteredNotes, (list) => {
  if (activeId.value && !list.some(n => n.id === activeId.value)) {
    activeId.value = list[0]?.id ?? null;
  }
});

onUnmounted(async () => {
  if (isSpeaking.value) {
    await fasty.tts.stop().catch(() => {});
  }
});
</script>

<template>
  <div class="memo">
    <!-- 左侧列表 -->
    <aside class="sidebar">
      <div class="sidebar-head">
        <div class="search-wrap">
          <Search :size="13" class="search-icon" />
          <input v-model="searchQuery" class="search-input" :placeholder="$t('memo.searchPlaceholder')" />
        </div>
        <button class="add-btn" :title="$t('memo.addNew')" @click="addNote"><Plus :size="14" /></button>
      </div>

      <div class="note-list">
        <button
          v-for="note in filteredNotes"
          :key="note.id"
          :class="['note-item', { active: note.id === activeId }]"
          @click="selectNote(note.id)"
        >
          <div class="note-item-top">
            <span class="note-title">{{ note.title || $t('memo.untitled') }}</span>
            <Pin v-if="note.pinned" :size="10" class="pin-icon" />
          </div>
          <span class="note-preview">{{ plainPreview(note.content) }}</span>
          <span class="note-time">{{ formatTime(note.updatedAt) }}</span>
        </button>
        <div v-if="!filteredNotes.length" class="empty-list">
          {{ searchQuery ? $t('memo.noMatch') : $t('memo.emptyHint') }}
        </div>
      </div>
    </aside>

    <!-- 右侧编辑 -->
    <main class="editor">
      <template v-if="activeNote">
        <div class="editor-head">
          <input
            v-model="activeNote.title"
            class="title-input"
            :placeholder="$t('memo.titlePlaceholder')"
            @input="touchNote(activeNote)"
          />
          <div class="editor-actions">
            <button
              class="icon-btn speak"
              :title="isSpeaking ? ($t('memo.stopSpeak') ?? '停止朗读') : ($t('memo.speak') ?? '朗读')"
              @click="speakNote"
              :disabled="!activeNote?.content.trim()"
            >
              <VolumeX v-if="isSpeaking" :size="13" class="speaking" />
              <Volume2 v-else :size="13" />
            </button>
            <button
              :class="['icon-btn', { pinned: activeNote.pinned }]"
              :title="$t('common.pin')"
              @click="togglePin(activeNote)"
            >
              <Pin :size="13" />
            </button>
            <button class="icon-btn del" :title="$t('common.delete')" @click="deleteNote(activeNote.id)">
              <Trash2 :size="13" />
            </button>
          </div>
        </div>

        <!-- WYSIWYG 工具栏：所见即所得格式按钮 -->
        <div v-if="editMode === 'wysiwyg'" class="fmt-toolbar">
          <button class="fmt-btn" :class="{ active: editor?.isActive('bold') }" :title="$t('common.bold')" @mousedown.prevent="editor?.chain().focus().toggleBold().run()">
            <Bold :size="13" />
          </button>
          <button class="fmt-btn" :class="{ active: editor?.isActive('italic') }" :title="$t('common.italic')" @mousedown.prevent="editor?.chain().focus().toggleItalic().run()">
            <Italic :size="13" />
          </button>
          <button class="fmt-btn" :class="{ active: editor?.isActive('strike') }" :title="$t('common.strike')" @mousedown.prevent="editor?.chain().focus().toggleStrike().run()">
            <Strikethrough :size="13" />
          </button>
          <span class="fmt-sep" />
          <button class="fmt-btn" :class="{ active: editor?.isActive('heading', { level: 1 }) }" :title="'H1'" @mousedown.prevent="editor?.chain().focus().toggleHeading({ level: 1 }).run()">
            <Heading1 :size="13" />
          </button>
          <button class="fmt-btn" :class="{ active: editor?.isActive('heading', { level: 2 }) }" :title="'H2'" @mousedown.prevent="editor?.chain().focus().toggleHeading({ level: 2 }).run()">
            <Heading2 :size="13" />
          </button>
          <button class="fmt-btn" :class="{ active: editor?.isActive('heading', { level: 3 }) }" :title="'H3'" @mousedown.prevent="editor?.chain().focus().toggleHeading({ level: 3 }).run()">
            <Heading3 :size="13" />
          </button>
          <span class="fmt-sep" />
          <button class="fmt-btn" :class="{ active: editor?.isActive('bulletList') }" :title="$t('common.bulletList')" @mousedown.prevent="editor?.chain().focus().toggleBulletList().run()">
            <List :size="13" />
          </button>
          <button class="fmt-btn" :class="{ active: editor?.isActive('orderedList') }" :title="$t('common.orderedList')" @mousedown.prevent="editor?.chain().focus().toggleOrderedList().run()">
            <ListOrdered :size="13" />
          </button>
          <button class="fmt-btn" :class="{ active: editor?.isActive('blockquote') }" :title="$t('common.blockquote')" @mousedown.prevent="editor?.chain().focus().toggleBlockquote().run()">
            <Quote :size="13" />
          </button>
          <button class="fmt-btn" :class="{ active: editor?.isActive('code') }" :title="$t('common.code')" @mousedown.prevent="editor?.chain().focus().toggleCode().run()">
            <Code2 :size="13" />
          </button>
          <span class="fmt-sep" />
          <button class="fmt-btn" :title="$t('common.undo')" @mousedown.prevent="editor?.chain().focus().undo().run()">
            <Undo2 :size="13" />
          </button>
          <button class="fmt-btn" :title="$t('common.redo')" @mousedown.prevent="editor?.chain().focus().redo().run()">
            <Redo2 :size="13" />
          </button>
          <span class="fmt-spacer" />
          <button class="fmt-btn" :title="$t('memo.markdownSource')" @click="toggleEditMode">
            <FileCode2 :size="13" />
          </button>
        </div>
        <div v-else class="src-toolbar">
          <span class="src-hint">Markdown</span>
          <span class="fmt-spacer" />
          <button class="fmt-btn active" :title="$t('memo.markdownSource')" @click="toggleEditMode">
            <FileCode2 :size="13" />
          </button>
        </div>

        <!-- 正文：WYSIWYG 所见即所得编辑 / Markdown 源码 -->
        <div v-if="editMode === 'wysiwyg'" class="wysiwyg-body">
          <EditorContent :editor="editor" class="wysiwyg-content" />
        </div>
        <textarea
          v-else
          v-model="activeNote.content"
          class="content-area"
          :placeholder="$t('memo.contentPlaceholder')"
          @input="touchNote(activeNote)"
        />
      </template>
      <div v-else class="empty-editor">
        <FileText :size="32" class="empty-icon" />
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
}

/* ── 左侧列表 ── */
.sidebar {
  width: 200px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}

.sidebar-head {
  display: flex;
  gap: 6px;
  padding: 8px;
  border-bottom: 1px solid var(--color-border-light);
}

.search-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  min-width: 0;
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

.add-btn {
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-sm);
  background: var(--color-accent);
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.add-btn:hover {
  opacity: 0.9;
}

.note-list {
  flex: 1;
  overflow-y: auto;
  padding: 4px;
}

.note-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: 8px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s;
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

.pin-icon {
  color: var(--color-accent);
  flex-shrink: 0;
}

.note-preview {
  font-size: 10px;
  color: var(--color-text-tertiary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.note-time {
  font-size: 9px;
  color: var(--color-text-tertiary);
}

.empty-list {
  text-align: center;
  padding: 24px 8px;
  font-size: 11px;
  color: var(--color-text-tertiary);
}

/* ── 右侧编辑 ── */
.editor {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 10px;
  gap: 8px;
}

.editor-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.title-input {
  flex: 1;
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: 14px;
  font-weight: 600;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  outline: none;
}

.title-input:focus {
  border-color: var(--color-accent);
}

.editor-actions {
  display: flex;
  gap: 4px;
}

.icon-btn {
  width: 28px;
  height: 28px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-tertiary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-secondary);
}

.icon-btn.pinned {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.icon-btn.del:hover {
  border-color: var(--color-error);
  background: var(--color-error);
  color: #fff;
}

.icon-btn.speak:disabled { opacity:0.3; cursor:not-allowed; }
.speaking { color:var(--color-accent); animation:pulse 1s ease-in-out infinite; }
@keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:0.4; } }

/* ── WYSIWYG 工具栏 ── */
.fmt-toolbar,
.src-toolbar {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-secondary);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.fmt-btn {
  display: flex; align-items: center; justify-content: center;
  width: 26px; height: 24px;
  border: none; background: transparent; color: var(--color-text-tertiary);
  border-radius: var(--radius-sm); cursor: pointer;
}
.fmt-btn:hover { background: var(--color-bg-tertiary); color: var(--color-text-primary); }
.fmt-btn.active { background: var(--color-accent); color: #fff; }
.fmt-sep { width: 1px; height: 16px; background: var(--color-border); margin: 0 4px; }
.fmt-spacer { flex: 1; }
.src-hint { font-size: 10px; color: var(--color-text-tertiary); letter-spacing: 0.5px; padding: 0 6px; }

/* ── WYSIWYG 正文 ── */
.wysiwyg-body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--color-bg-primary);
}
.wysiwyg-content {
  flex: 1;
  overflow-y: auto;
}
.wysiwyg-content :deep(.ProseMirror) {
  min-height: 100%;
  padding: 10px 12px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--color-text-primary);
  outline: none;
  word-break: break-word;
}
.wysiwyg-content :deep(.ProseMirror > *:first-child) { margin-top: 0; }
.wysiwyg-content :deep(.ProseMirror > *:last-child) { margin-bottom: 0; }
.wysiwyg-content :deep(.ProseMirror p.is-editor-empty:first-child::before) {
  content: attr(data-placeholder);
  float: left;
  height: 0;
  color: var(--color-text-tertiary);
  pointer-events: none;
}

/* ProseMirror 内容排版 */
.wysiwyg-content :deep(.ProseMirror h1) { font-size: 1.5em; font-weight: 700; margin: 14px 0 8px; padding-bottom: 6px; border-bottom: 1px solid var(--color-border-light); }
.wysiwyg-content :deep(.ProseMirror h2) { font-size: 1.25em; font-weight: 600; margin: 12px 0 6px; }
.wysiwyg-content :deep(.ProseMirror h3) { font-size: 1.1em; font-weight: 600; margin: 10px 0 4px; }
.wysiwyg-content :deep(.ProseMirror p) { margin: 6px 0; }
.wysiwyg-content :deep(.ProseMirror ul),
.wysiwyg-content :deep(.ProseMirror ol) { padding-left: 22px; margin: 6px 0; }
.wysiwyg-content :deep(.ProseMirror li) { margin: 3px 0; }
.wysiwyg-content :deep(.ProseMirror blockquote) { border-left: 3px solid var(--color-accent); padding: 4px 12px; margin: 8px 0; color: var(--color-text-secondary); background: var(--color-bg-secondary); border-radius: 0 var(--radius-sm) var(--radius-sm) 0; }
.wysiwyg-content :deep(.ProseMirror code) { font-family: var(--font-mono); font-size: 0.9em; padding: 1px 4px; background: var(--color-bg-tertiary); border-radius: var(--radius-sm); }
.wysiwyg-content :deep(.ProseMirror pre) { padding: 12px; border-radius: var(--radius-md); background: var(--color-bg-tertiary); overflow-x: auto; margin: 8px 0; }
.wysiwyg-content :deep(.ProseMirror pre code) { background: transparent; padding: 0; }
.wysiwyg-content :deep(.ProseMirror hr) { border: none; border-top: 1px solid var(--color-border-light); margin: 12px 0; }
.wysiwyg-content :deep(.ProseMirror a) { color: var(--color-accent); text-decoration: none; }
.wysiwyg-content :deep(.ProseMirror a:hover) { text-decoration: underline; }
.wysiwyg-content :deep(.ProseMirror img) { max-width: 100%; border-radius: var(--radius-md); }
.wysiwyg-content :deep(.ProseMirror strong) { font-weight: 600; }
.wysiwyg-content :deep(.ProseMirror del) { color: var(--color-text-tertiary); }
.wysiwyg-content :deep(.ProseMirror li > p) { margin: 0; }

.content-area {
  flex: 1;
  min-height: 0;
  padding: 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: 13px;
  font-family: var(--font-mono);
  line-height: 1.6;
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  outline: none;
  resize: none;
}

.content-area:focus {
  border-color: var(--color-accent);
}

.empty-editor {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--color-text-tertiary);
  font-size: 12px;
}

.empty-icon {
  opacity: 0.4;
}
</style>
