<!-- @author ixxxxoooo -->
<!-- 便签插件（Sticky Notes）— Typora 即时 Markdown 风格，无实体标题栏，上层悬浮控制条，独立便签窗口 -->
<script setup lang="ts">
import type { StickyNoteColorTheme, StickyNoteItem, StickyNoteSettings } from './constants';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import { ExternalLink, History, Palette, Pin, PinOff, Plus, Search, Settings, Trash2, X } from 'lucide-vue-next';
import Turndown from 'turndown';
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { getMarkdownIt } from '@/composables/useMarkdown';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { DEFAULT_SETTINGS, getColorTheme, getNextRandomColor, NOTE_COLORS } from './constants';

const { t } = useI18n();
// eslint-disable-next-line ts/no-explicit-any -- useRoute() 在独立窗口中不可用，需要 catch 后赋 null
let route: any = null;
try {
  route = useRoute();
}
catch {
  route = null;
}
// eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
const pluginData = inject<Record<string, any>>('pluginData', {});

// ─────────────────────── 数据状态 ───────────────────────
const allNotes = ref<Record<string, StickyNoteItem>>({});
const currentNoteId = ref<string>('');
const settings = ref<StickyNoteSettings>({ ...DEFAULT_SETTINGS });
const isPinned = ref(true);
const isStandalone = ref(false);

// 悬浮条显示控制（完全悬浮在上层，不占位，不改变内容区高度）
const isBarHovered = ref(false);
const isMouseNearTop = ref(false);
let hideBarTimer: ReturnType<typeof setTimeout> | null = null;

// 浮层控制
const showColorPicker = ref(false);
const showSettings = ref(false);
const showHistory = ref(false);
const searchQuery = ref('');
const customColorInput = ref<HTMLInputElement | null>(null);

const STORAGE_KEY = 'fasty-sticky-notes-data-v3';
const SETTINGS_KEY = 'fasty-sticky-notes-settings-v3';

// ─────────────────────── Markdown 核心驱动 ───────────────────────
const md = getMarkdownIt();
const turndown = new Turndown({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
let applyingExternal = false;

function renderMd(content: string): string {
  return content ? md.render(content) : '';
}

// ─────────────────────── 计算属性 ───────────────────────
const currentNote = computed<StickyNoteItem | undefined>(() => {
  if (!currentNoteId.value)
    return undefined;
  return allNotes.value[currentNoteId.value];
});

const currentTheme = computed<StickyNoteColorTheme>(() => {
  if (!currentNote.value)
    return NOTE_COLORS[0];
  return getColorTheme(currentNote.value.colorId);
});

// 动态便签样式变量
const noteStyleVars = computed(() => {
  const theme = currentTheme.value;
  const isCustom = currentNote.value?.colorId === 'custom' && currentNote.value?.customColor;
  const customHex = currentNote.value?.customColor || '#FEF3A2';

  if (isCustom) {
    return {
      '--note-bg': customHex,
      '--note-text': '#1E293B',
      '--note-border': 'rgba(0, 0, 0, 0.12)',
      '--note-meta': 'rgba(30, 41, 59, 0.65)',
      '--note-opacity': (settings.value.opacity / 100).toString(),
    };
  }

  return {
    '--note-bg-light': theme.bgLight,
    '--note-bg-dark': theme.bgDark,
    '--note-border-light': theme.borderLight,
    '--note-border-dark': theme.borderDark,
    '--note-text-light': theme.textLight,
    '--note-text-dark': theme.textDark,
    '--note-meta-light': theme.metaLight,
    '--note-meta-dark': theme.metaDark,
    '--note-opacity': (settings.value.opacity / 100).toString(),
  };
});

// 悬浮条是否可见：设置/调色盘/历史抽屉打开时、或鼠标在顶部、或悬停悬浮条时可见
const isFloatingBarVisible = computed(() => {
  if (!settings.value.autoHideHeader)
    return true;
  return isBarHovered.value || isMouseNearTop.value || showColorPicker.value || showSettings.value || showHistory.value;
});

// ─────────────────────── TipTap 编辑器（Typora 风格 WYSIWYG） ───────────────────────
const editor = useEditor({
  content: '',
  autofocus: 'end',
  extensions: [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
    }),
    Placeholder.configure({
      placeholder: t('stickyNotes.emptyPlaceholder'),
    }),
  ],
  onUpdate: ({ editor: ed }) => syncFromEditor(ed),
});

function syncFromEditor(ed: { getHTML: () => string }) {
  if (applyingExternal || !currentNote.value)
    return;
  const html = ed.getHTML() || '';
  currentNote.value.content = turndown.turndown(html);
  currentNote.value.updatedAt = Date.now();
  void saveAllData();
}

function applyNoteToEditor(note?: StickyNoteItem) {
  if (!editor.value || !note)
    return;
  applyingExternal = true;
  editor.value.commands.setContent(renderMd(note.content));
  applyingExternal = false;
  nextTick(() => {
    editor.value?.commands.focus('end');
  });
}

// ─────────────────────── 存储与数据管理 ───────────────────────
async function broadcastSync() {
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit('sticky-notes:sync', { lastActiveId: currentNoteId.value });
  }
  catch (e: unknown) {
    logger.debug('StickyNotes', '广播同步失败（非 Tauri 环境可忽略）', e);
  }
}

async function saveAllData(shouldBroadcast = true) {
  const payload = {
    notes: allNotes.value,
    lastActiveId: currentNoteId.value,
  };
  pluginData.stickyNotes = payload;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings.value));
  }
  catch (e: unknown) {
    logger.warn('StickyNotes', 'localStorage 保存失败', e);
  }
  try {
    await fasty.db.put('sticky-notes', 'notes_v3', JSON.stringify(payload));
    await fasty.db.put('sticky-notes', 'settings_v3', JSON.stringify(settings.value));
  }
  catch (e: unknown) {
    logger.warn('StickyNotes', 'SQLite 保存失败', e);
  }
  if (shouldBroadcast) {
    void broadcastSync();
  }
}

async function loadAllData() {
  // 1. 读取配置
  try {
    const localSettings = localStorage.getItem(SETTINGS_KEY);
    if (localSettings) {
      settings.value = { ...DEFAULT_SETTINGS, ...JSON.parse(localSettings) };
    }
    else {
      const dbSettings = await fasty.db.get('sticky-notes', 'settings_v3');
      if (dbSettings && typeof dbSettings === 'string') {
        settings.value = { ...DEFAULT_SETTINGS, ...JSON.parse(dbSettings) };
      }
    }
  }
  catch {
    settings.value = { ...DEFAULT_SETTINGS };
  }

  // 2. 读取所有便签池
  let loadedNotes: Record<string, StickyNoteItem> = {};
  let lastId = '';

  if (pluginData.stickyNotes?.notes) {
    loadedNotes = pluginData.stickyNotes.notes;
    lastId = pluginData.stickyNotes.lastActiveId || '';
  }

  if (Object.keys(loadedNotes).length === 0) {
    try {
      const localData = localStorage.getItem(STORAGE_KEY);
      if (localData) {
        const parsed = JSON.parse(localData);
        if (parsed.notes && typeof parsed.notes === 'object') {
          loadedNotes = parsed.notes;
          lastId = parsed.lastActiveId || '';
        }
      }
    }
    catch {
      // 忽略
    }
  }

  if (Object.keys(loadedNotes).length === 0) {
    try {
      const dbData = await fasty.db.get('sticky-notes', 'notes_v3');
      if (dbData && typeof dbData === 'string') {
        const parsed = JSON.parse(dbData);
        if (parsed.notes && typeof parsed.notes === 'object') {
          loadedNotes = parsed.notes;
          lastId = parsed.lastActiveId || '';
        }
      }
    }
    catch {
      // 忽略
    }
  }

  allNotes.value = loadedNotes;

  // 3. 确定当前窗口展示哪张便签
  const isBlank = route?.query?.blank === '1';
  const queryNoteId = route?.query?.noteId as string | undefined;
  const queryColor = route?.query?.color as string | undefined;

  if (isBlank && queryNoteId) {
    // 核心保证：新建独立便签 100% 为全新空白便签，严格继承传入的随机色彩，绝不加载旧内容
    const freshColor = queryColor || getNextRandomColor();
    const freshNote: StickyNoteItem = {
      id: queryNoteId,
      content: '',
      colorId: freshColor,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    allNotes.value[queryNoteId] = freshNote;
    currentNoteId.value = queryNoteId;
    void saveAllData();
  }
  else if (queryNoteId && allNotes.value[queryNoteId]) {
    currentNoteId.value = queryNoteId;
  }
  else if (queryNoteId) {
    // 携带了目标 ID 但跨窗口 Storage 尚在同步中，先以空白保底，绝不可跨号回退到旧便签
    const fallbackNote: StickyNoteItem = {
      id: queryNoteId,
      content: '',
      colorId: queryColor || 'yellow',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    allNotes.value[queryNoteId] = fallbackNote;
    currentNoteId.value = queryNoteId;
    void saveAllData();
  }
  else {
    // 仅在主窗口/未指定具体便签时恢复上次活跃便签或首张便签
    const targetId = lastId;
    if (targetId && allNotes.value[targetId]) {
      currentNoteId.value = targetId;
    }
    else {
      const existingIds = Object.keys(allNotes.value);
      if (existingIds.length > 0) {
        currentNoteId.value = existingIds[0];
      }
      else {
        // 创建初始默认便签
        const now = Date.now();
        const initialId = `note-${now}`;
        const initialNote: StickyNoteItem = {
          id: initialId,
          content: `# 欢迎使用便签 📝\n\n- 所见即所得 Markdown 极简输入\n- 打字时打 **粗体** 或 # 标题 即可自动排版\n- 按 **⌘N** 新建一个独立的便签小窗\n- 标题栏悬浮于上层，不挤占内容区高度\n- 默认桌面置顶与半透明自适应`,
          colorId: 'yellow',
          createdAt: now,
          updatedAt: now,
        };
        allNotes.value[initialId] = initialNote;
        currentNoteId.value = initialId;
        void saveAllData();
      }
    }
  }

  applyNoteToEditor(currentNote.value);
}

// ─────────────────────── 历史便签抽屉管理 ───────────────────────
function toggleHistoryDrawer() {
  showHistory.value = !showHistory.value;
  if (showHistory.value) {
    showColorPicker.value = false;
    showSettings.value = false;
    searchQuery.value = '';
  }
}

const noteList = computed(() => {
  const list = Object.values(allNotes.value).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const q = searchQuery.value.trim().toLowerCase();
  if (!q)
    return list;
  return list.filter(item => (item.content || '').toLowerCase().includes(q));
});

function formatRelativeTime(ts: number): string {
  if (!ts)
    return '';
  const diff = Date.now() - ts;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute)
    return t('stickyNotes.justNow');
  if (diff < hour)
    return t('stickyNotes.minutesAgo', { m: Math.max(1, Math.floor(diff / minute)) });
  if (diff < day)
    return t('stickyNotes.hoursAgo', { h: Math.max(1, Math.floor(diff / hour)) });
  return t('stickyNotes.daysAgo', { d: Math.max(1, Math.floor(diff / day)) });
}

function getNoteSummary(content: string): string {
  if (!content || !content.trim())
    return t('stickyNotes.emptyPlaceholder');
  const plain = content
    .replace(/#{1,6}\s+/g, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/`{1,3}(.*?)`{1,3}/g, '$1')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/\n+/g, ' ')
    .trim();
  return plain.slice(0, 50) || t('stickyNotes.emptyPlaceholder');
}

function switchToNote(noteId: string) {
  if (noteId === currentNoteId.value) {
    showHistory.value = false;
    return;
  }
  currentNoteId.value = noteId;
  applyNoteToEditor(allNotes.value[noteId]);
  showHistory.value = false;
  void saveAllData();
}

async function openNoteInNewWindow(noteId: string) {
  const targetNote = allNotes.value[noteId];
  if (!targetNote)
    return;
  try {
    const { getCurrentWebviewWindow, WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const { Effect, EffectState } = await import('@tauri-apps/api/window');
    const curWin = getCurrentWebviewWindow();
    const sf = await curWin.scaleFactor();
    const pos = await curWin.outerPosition();
    const logicalX = Math.round(pos.x / sf) + 26;
    const logicalY = Math.round(pos.y / sf) + 26;

    // 规范命名为 plugin-sticky-notes-${Date.now()}，对齐 Tauri capabilities 与 isDetachWindow 判定
    const label = `plugin-sticky-notes-${Date.now()}`;
    const pluginUrl = `/#/plugin/sticky-notes?noteId=${encodeURIComponent(noteId)}&manage=1`;

    const win = new WebviewWindow(label, {
      url: pluginUrl,
      title: t('stickyNotes.title'),
      width: 320,
      height: 340,
      minWidth: 240,
      minHeight: 220,
      x: logicalX,
      y: logicalY,
      decorations: false,
      transparent: true,
      shadow: true,
      resizable: true,
      alwaysOnTop: isPinned.value,
      visible: false,
      windowEffects: {
        effects: [Effect.HudWindow],
        radius: 12,
        state: EffectState.Active,
      },
    });

    win.once('tauri://created', () => {
      setTimeout(() => {
        void win.show().then(() => win.setFocus());
      }, 100);
    });
    showHistory.value = false;
  }
  catch {
    switchToNote(noteId);
  }
}

async function deleteNoteItem(noteId: string) {
  const updated = { ...allNotes.value };
  delete updated[noteId];
  allNotes.value = updated;
  await saveAllData();
  void broadcastSync();
  if (currentNoteId.value === noteId) {
    const remainingIds = Object.keys(updated);
    if (remainingIds.length > 0) {
      currentNoteId.value = remainingIds[0];
      applyNoteToEditor(allNotes.value[remainingIds[0]]);
    }
    else {
      const now = Date.now();
      const newId = `note-${now}`;
      const newNote: StickyNoteItem = {
        id: newId,
        content: '',
        colorId: getNextRandomColor(),
        createdAt: now,
        updatedAt: now,
      };
      allNotes.value = { [newId]: newNote };
      currentNoteId.value = newId;
      applyNoteToEditor(newNote);
      await saveAllData();
    }
  }
}

// ─────────────────────── 新建独立便签窗口 ───────────────────────
/** 新建一个全新的独立便签小窗（空白内容 + 随机不重样色彩） */
async function createNewStickyWindow() {
  const currentId = currentNote.value?.colorId || 'yellow';
  const nextColor = getNextRandomColor(currentId);
  const now = Date.now();
  const newId = `note-${now}-${Math.random().toString(36).slice(2, 6)}`;

  const newNote: StickyNoteItem = {
    id: newId,
    content: '',
    colorId: nextColor,
    createdAt: now,
    updatedAt: now,
  };

  allNotes.value[newId] = newNote;
  await saveAllData();
  showHistory.value = false;

  // 调用 Tauri 创建错位排列的全新便签小窗
  try {
    const { getCurrentWebviewWindow, WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const { Effect, EffectState } = await import('@tauri-apps/api/window');
    const curWin = getCurrentWebviewWindow();
    const sf = await curWin.scaleFactor();
    const pos = await curWin.outerPosition();
    const logicalX = Math.round(pos.x / sf) + 26;
    const logicalY = Math.round(pos.y / sf) + 26;

    // 核心修复：label 必须以 plugin- 开头，以匹配 default.json 中 windows: ["plugin-*"] 的 capabilities
    // 同时 URL 明确带上 blank=1 和 color 参数，新窗口 100% 呈现空白与随机色彩
    const label = `plugin-sticky-notes-${Date.now()}`;
    const pluginUrl = `/#/plugin/sticky-notes?noteId=${encodeURIComponent(newId)}&color=${encodeURIComponent(nextColor)}&blank=1&manage=1`;

    const win = new WebviewWindow(label, {
      url: pluginUrl,
      title: t('stickyNotes.title'),
      width: 320,
      height: 340,
      minWidth: 240,
      minHeight: 220,
      x: logicalX,
      y: logicalY,
      decorations: false,
      transparent: true,
      shadow: true,
      resizable: true,
      alwaysOnTop: isPinned.value,
      visible: false,
      windowEffects: {
        effects: [Effect.HudWindow],
        radius: 12,
        state: EffectState.Active,
      },
    });

    win.once('tauri://created', () => {
      // 适度延时等待首帧合成，彻底杜绝闪白
      setTimeout(() => {
        void win.show().then(() => win.setFocus());
      }, 100);
    });
  }
  catch {
    // 降级：当前窗口直接切换到该新便签
    currentNoteId.value = newId;
    applyNoteToEditor(newNote);
  }
}

// ─────────────────────── 核心操作函数 ───────────────────────
function selectColor(colorId: string) {
  if (currentNote.value) {
    currentNote.value.colorId = colorId;
    currentNote.value.customColor = undefined;
    currentNote.value.updatedAt = Date.now();
    void saveAllData();
  }
  showColorPicker.value = false;
}

function openCustomColorPicker() {
  customColorInput.value?.click();
}

function onCustomColorChange(e: Event) {
  const val = (e.target as HTMLInputElement).value;
  if (currentNote.value && val) {
    currentNote.value.colorId = 'custom';
    currentNote.value.customColor = val;
    currentNote.value.updatedAt = Date.now();
    void saveAllData();
  }
  showColorPicker.value = false;
}

async function togglePin() {
  isPinned.value = !isPinned.value;
  try {
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const win = getCurrentWebviewWindow();
    await win.setAlwaysOnTop(isPinned.value);
  }
  catch {
    // 忽略
  }
}

async function closeWindow() {
  try {
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const win = getCurrentWebviewWindow();
    await win.close();
  }
  catch {
    // 忽略
  }
}

// ─────────────────────── 焦点守护与鼠标交互 ───────────────────────
/**
 * 容器级鼠标按下事件拦截：
 * 点击便签任何空白区域时，阻止默认失焦行为，严格保持当前输入光标位置不漂移；
 * 同时坚决放行原生拖拽区域与弹窗浮层，彻底杜绝 macOS 窗口拖拽手势被打断导致的跳帧与漂移
 */
function onContainerMouseDown(e: MouseEvent) {
  const target = e.target as HTMLElement | null;
  if (!target)
    return;

  // 1. 拖拽区域绝对不能阻止默认行为，否则会打断 WebKit 原生手势与 macOS AppKit 窗口移动，导致跳帧、躲鼠标与漂移
  if (
    target.closest('[data-tauri-drag-region]')
    || target.closest('.sticky-floating-bar')
    || target.closest('.floating-drag-area')
  ) {
    return;
  }

  // 2. 弹窗浮层（调色盘、设置菜单）、历史抽屉、所有交互控件与按钮直接放行，避免破坏弹窗内部交互与抢夺焦点
  if (
    target.closest('.color-popover')
    || target.closest('.settings-popover')
    || target.closest('.history-drawer')
    || target.closest('button')
    || target.tagName === 'INPUT'
    || target.tagName === 'TEXTAREA'
    || target.tagName === 'SELECT'
  ) {
    return;
  }

  // 3. 如果点击在 TipTap 富文本编辑区内部，由 ProseMirror 原生接管光标定位与划选
  if (target.closest('.tiptap')) {
    return;
  }

  // 4. 仅当点击在便签主体的空白区域（如文字下方大片留白、周围边距）时：
  // 阻止 mousedown 默认失焦行为，严格保持当前输入光标位置不丢失
  e.preventDefault();

  // 5. 确保编辑器维持聚焦状态
  if (editor.value) {
    editor.value.commands.focus();
  }
}

// ─────────────────────── 鼠标悬浮感应 ───────────────────────
function onContainerMouseMove(e: MouseEvent) {
  if (e.clientY <= 38) {
    isMouseNearTop.value = true;
    if (hideBarTimer) {
      clearTimeout(hideBarTimer);
      hideBarTimer = null;
    }
  }
  else if (!isBarHovered.value && !showColorPicker.value && !showSettings.value && !showHistory.value) {
    if (!hideBarTimer) {
      hideBarTimer = setTimeout(() => {
        isMouseNearTop.value = false;
        hideBarTimer = null;
      }, 800);
    }
  }
}

function onContainerMouseLeave() {
  if (!isBarHovered.value && !showColorPicker.value && !showSettings.value && !showHistory.value) {
    isMouseNearTop.value = false;
  }
}

function onBarMouseEnter() {
  isBarHovered.value = true;
  if (hideBarTimer) {
    clearTimeout(hideBarTimer);
    hideBarTimer = null;
  }
}

function onBarMouseLeave() {
  isBarHovered.value = false;
  if (!isMouseNearTop.value && !showColorPicker.value && !showSettings.value && !showHistory.value) {
    hideBarTimer = setTimeout(() => {
      isMouseNearTop.value = false;
      hideBarTimer = null;
    }, 600);
  }
}

function onKeydown(e: KeyboardEvent) {
  const isMeta = e.metaKey || e.ctrlKey;
  if (e.key === 'Escape') {
    if (showHistory.value) {
      showHistory.value = false;
      e.preventDefault();
      return;
    }
    if (showColorPicker.value || showSettings.value) {
      showColorPicker.value = false;
      showSettings.value = false;
      e.preventDefault();
      return;
    }
  }
  if (isMeta && e.key.toLowerCase() === 'n') {
    e.preventDefault();
    void createNewStickyWindow();
  }
  else if (isMeta && (e.key.toLowerCase() === 'l' || e.key.toLowerCase() === 'h')) {
    e.preventDefault();
    toggleHistoryDrawer();
  }
  else if (isMeta && e.key.toLowerCase() === 'w') {
    if (isStandalone.value) {
      e.preventDefault();
      void closeWindow();
    }
  }
}

// ─────────────────────── 生命周期与跨窗同步 ───────────────────────
let unlistenSync: (() => void) | null = null;

onMounted(async () => {
  await loadAllData();

  try {
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const win = getCurrentWebviewWindow();
    isStandalone.value = win.label !== 'launcher';
    if (isStandalone.value && settings.value.defaultAlwaysOnTop) {
      isPinned.value = true;
      await win.setAlwaysOnTop(true);
    }
  }
  catch {
    isStandalone.value = false;
  }

  // 跨窗口同步便签池数据
  try {
    const { listen } = await import('@tauri-apps/api/event');
    unlistenSync = await listen('sticky-notes:sync', () => {
      const localData = localStorage.getItem(STORAGE_KEY);
      if (localData) {
        try {
          const parsed = JSON.parse(localData);
          if (parsed.notes && typeof parsed.notes === 'object') {
            allNotes.value = parsed.notes;
            if (currentNoteId.value && parsed.notes[currentNoteId.value]) {
              const remote = parsed.notes[currentNoteId.value];
              if (currentNote.value && remote.updatedAt > currentNote.value.updatedAt) {
                currentNote.value.colorId = remote.colorId;
                currentNote.value.customColor = remote.customColor;
                if (remote.content !== currentNote.value.content) {
                  currentNote.value.content = remote.content;
                  applyNoteToEditor(remote);
                }
              }
            }
          }
        }
        catch {
          // 忽略解析错误
        }
      }
    });
  }
  catch {
    // 忽略非 Tauri 环境
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeydown);
  }
});

onUnmounted(() => {
  // 销毁 TipTap 编辑器实例，防止内存泄漏（AGENTS.md 第 12 节）
  editor.value?.destroy();

  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onKeydown);
  }
  unlistenSync?.();
  if (hideBarTimer) {
    clearTimeout(hideBarTimer);
    hideBarTimer = null;
  }
  void saveAllData(false);
});

watch(
  settings,
  () => {
    void saveAllData();
  },
  { deep: true },
);

watch(
  () => route?.query?.noteId,
  (newId) => {
    if (newId && typeof newId === 'string' && allNotes.value[newId]) {
      currentNoteId.value = newId;
      applyNoteToEditor(allNotes.value[newId]);
    }
  },
);
</script>

<template>
  <div
    class="sticky-container"
    :class="[
      `theme-${currentTheme.id}`,
      `font-${settings.fontSize}`,
      { 'is-custom-color': currentNote?.colorId === 'custom' },
    ]"
    :style="noteStyleVars"
    @mousedown="onContainerMouseDown"
    @mousemove="onContainerMouseMove"
    @mouseleave="onContainerMouseLeave"
  >
    <!-- ──────────────── 悬浮操作胶囊栏（绝对定位在上层，不占位，不挤压内容高度） ──────────────── -->
    <header
      class="sticky-floating-bar"
      :class="{ visible: isFloatingBarVisible }"
      data-tauri-drag-region
      @mouseenter="onBarMouseEnter"
      @mouseleave="onBarMouseLeave"
    >
      <!-- 左侧：新建独立便签窗口按钮 + 便签历史抽屉按钮 -->
      <div class="floating-left-actions" data-tauri-drag-region>
        <button class="floating-btn" :title="`${$t('stickyNotes.newNote')} (⌘N)`" @click="createNewStickyWindow">
          <Plus :size="13" />
        </button>
        <button
          class="floating-btn"
          :class="{ active: showHistory }"
          :title="`${$t('stickyNotes.history')} (⌘L)`"
          @click="toggleHistoryDrawer"
        >
          <History :size="12" />
        </button>
      </div>

      <!-- 中间：全透窗口拖拽区 -->
      <div class="floating-drag-area" data-tauri-drag-region />

      <!-- 右侧：调色盘 / 置顶 / 设置 / 关闭 -->
      <div class="floating-actions" data-tauri-drag-region>
        <!-- 换颜色 -->
        <div class="popover-wrapper">
          <button
            class="floating-btn"
            :class="{ active: showColorPicker }"
            :title="$t('stickyNotes.color')"
            @click="
              showColorPicker = !showColorPicker;
              showSettings = false;
            "
          >
            <Palette :size="12" />
          </button>

          <!-- 调色盘浮层 -->
          <div v-if="showColorPicker" class="color-popover" @click.stop @mousedown.stop>
            <div class="palette-grid">
              <button
                v-for="c in NOTE_COLORS"
                :key="c.id"
                class="color-dot-btn"
                :class="{ active: currentNote?.colorId === c.id }"
                :style="{ backgroundColor: c.bgLight }"
                :title="$t(c.nameKey)"
                @click="selectColor(c.id)"
              />
              <button
                class="color-dot-btn custom-color-btn"
                :class="{ active: currentNote?.colorId === 'custom' }"
                :style="{ backgroundColor: currentNote?.customColor || '#FEF3A2' }"
                :title="$t('stickyNotes.customColor')"
                @click="openCustomColorPicker"
              >
                <Plus :size="10" />
              </button>
            </div>
            <input ref="customColorInput" type="color" class="hidden-color-picker" @change="onCustomColorChange">
          </div>
        </div>

        <!-- 置顶状态切换 -->
        <button
          class="floating-btn"
          :class="{ active: isPinned }"
          :title="isPinned ? $t('stickyNotes.unpin') : $t('stickyNotes.pin')"
          @click="togglePin"
        >
          <PinOff v-if="isPinned" :size="12" />
          <Pin v-else :size="12" />
        </button>

        <!-- 设置菜单 -->
        <div class="popover-wrapper">
          <button
            class="floating-btn"
            :class="{ active: showSettings }"
            :title="$t('stickyNotes.settings')"
            @click="
              showSettings = !showSettings;
              showColorPicker = false;
            "
          >
            <Settings :size="12" />
          </button>

          <!-- 设置菜单浮层 -->
          <div v-if="showSettings" class="settings-popover" @click.stop @mousedown.stop>
            <div class="settings-row-inline">
              <span class="settings-label">{{ $t('stickyNotes.autoHideHeader') }}</span>
              <button
                class="switch-btn"
                :class="{ active: settings.autoHideHeader }"
                @click="settings.autoHideHeader = !settings.autoHideHeader"
              >
                <span class="switch-thumb" />
              </button>
            </div>

            <div class="settings-row">
              <span class="settings-label">{{ $t('stickyNotes.fontSize') }}</span>
              <div class="font-size-group">
                <button
                  class="size-chip"
                  :class="{ active: settings.fontSize === 'sm' }"
                  @click="settings.fontSize = 'sm'"
                >
                  {{ $t('stickyNotes.fontSizeSm') }}
                </button>
                <button
                  class="size-chip"
                  :class="{ active: settings.fontSize === 'md' }"
                  @click="settings.fontSize = 'md'"
                >
                  {{ $t('stickyNotes.fontSizeMd') }}
                </button>
                <button
                  class="size-chip"
                  :class="{ active: settings.fontSize === 'lg' }"
                  @click="settings.fontSize = 'lg'"
                >
                  {{ $t('stickyNotes.fontSizeLg') }}
                </button>
                <button
                  class="size-chip"
                  :class="{ active: settings.fontSize === 'xl' }"
                  @click="settings.fontSize = 'xl'"
                >
                  {{ $t('stickyNotes.fontSizeXl') }}
                </button>
              </div>
            </div>

            <div class="settings-row">
              <span class="settings-label">{{ $t('stickyNotes.opacity') }}</span>
              <div class="opacity-slider-wrap">
                <input
                  v-model.number="settings.opacity"
                  type="range"
                  min="75"
                  max="100"
                  step="5"
                  class="opacity-slider"
                >
                <span class="opacity-val">{{ settings.opacity }}%</span>
              </div>
            </div>
          </div>
        </div>

        <!-- 独立小窗关闭按钮 -->
        <button v-if="isStandalone" class="floating-btn close-btn" title="关闭 (⌘W)" @click="closeWindow">
          <X :size="12" />
        </button>
      </div>
    </header>

    <!-- ──────────────── 便签主体内容区（通顶绝对定位，高度 100% 固定，绝无抖动） ──────────────── -->
    <main
      class="sticky-body"
      @click="
        showColorPicker = false;
        showSettings = false;
      "
    >
      <EditorContent v-if="editor" :editor="editor" class="tiptap-wrapper" />
    </main>

    <!-- ──────────────── 历史便签滑出抽屉 ──────────────── -->
    <transition name="drawer">
      <aside v-if="showHistory" class="history-drawer" @click.stop>
        <div class="history-header" data-tauri-drag-region>
          <div class="history-title-row">
            <span class="history-title">{{ $t('stickyNotes.historyTitle') }}</span>
            <span class="history-badge">{{ noteList.length }}</span>
            <div class="flex-1" data-tauri-drag-region />
            <button class="drawer-close-btn" :title="$t('common.close')" @click="showHistory = false">
              <X :size="13" />
            </button>
          </div>
          <!-- 搜索便签过滤框 -->
          <div class="history-search-row">
            <Search :size="12" class="search-icon" />
            <input
              v-model="searchQuery"
              type="text"
              class="history-search-input"
              :placeholder="$t('stickyNotes.searchNotes')"
            >
            <button v-if="searchQuery" class="clear-search-btn" @click="searchQuery = ''">
              <X :size="10" />
            </button>
          </div>
        </div>

        <!-- 便签卡片列表 -->
        <div class="history-list">
          <div v-if="noteList.length === 0" class="history-empty">
            {{ $t('stickyNotes.emptyNotes') }}
          </div>
          <div
            v-for="item in noteList"
            :key="item.id"
            class="history-item"
            :class="{ active: item.id === currentNoteId }"
            @click="switchToNote(item.id)"
          >
            <div
              class="item-color-bar"
              :style="{
                backgroundColor:
                  item.colorId === 'custom' && item.customColor
                    ? item.customColor
                    : getColorTheme(item.colorId).bgLight,
              }"
            />
            <div class="item-content-wrap">
              <div class="item-summary-line">
                <span class="item-summary">{{ getNoteSummary(item.content) }}</span>
                <span v-if="item.id === currentNoteId" class="item-current-tag">
                  {{ $t('stickyNotes.currentBadge') }}
                </span>
              </div>
              <div class="item-meta-line">
                <span class="item-time">{{ formatRelativeTime(item.updatedAt || item.createdAt) }}</span>
                <span class="item-chars">{{
                  $t('stickyNotes.charCount', { count: (item.content || '').length })
                }}</span>
              </div>
            </div>
            <!-- 快捷悬浮操作 -->
            <div class="item-actions" @click.stop>
              <button
                class="item-action-btn"
                :title="$t('stickyNotes.openInNewWindow')"
                @click.stop="openNoteInNewWindow(item.id)"
              >
                <ExternalLink :size="11" />
              </button>
              <button
                class="item-action-btn danger"
                :title="$t('stickyNotes.deleteNote')"
                @click.stop="deleteNoteItem(item.id)"
              >
                <Trash2 :size="11" />
              </button>
            </div>
          </div>
        </div>

        <!-- 底部快速新建按钮 -->
        <div class="history-footer">
          <button class="footer-new-btn" @click="createNewStickyWindow">
            <Plus :size="12" />
            <span>{{ $t('stickyNotes.newNote') }}</span>
          </button>
        </div>
      </aside>
    </transition>
  </div>
</template>

<style scoped>
/* ──────────────── 全局便签容器 ──────────────── */
.sticky-container {
  position: relative;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  user-select: none;
  overflow: hidden;
  transition:
    background-color 0.2s ease,
    opacity 0.15s ease;
  opacity: var(--note-opacity, 1);
  background-color: var(--note-bg-light);
  color: var(--note-text-light);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
}

:global(.dark) .sticky-container:not(.is-custom-color) {
  background-color: var(--note-bg-dark);
  color: var(--note-text-dark);
}

.sticky-container.is-custom-color {
  background-color: var(--note-bg);
  color: var(--note-text);
}

/* ──────────────── 字号阶梯 ──────────────── */
.sticky-container.font-sm {
  font-size: 12.5px;
}
.sticky-container.font-md {
  font-size: 14px;
}
.sticky-container.font-lg {
  font-size: 15.5px;
}
.sticky-container.font-xl {
  font-size: 17px;
}

/* ──────────────── 悬浮操作栏（脱离文档流，悬浮在上层，0高度影响） ──────────────── */
.sticky-floating-bar {
  position: absolute;
  top: 5px;
  left: 6px;
  right: 6px;
  height: 26px;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.05);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(0, 0, 0, 0.04);
  -webkit-app-region: drag;
  opacity: 0;
  pointer-events: none;
  transform: translateY(-4px);
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

:global(.dark) .sticky-floating-bar {
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.06);
}

.sticky-floating-bar.visible {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0);
}

.floating-drag-area {
  flex: 1;
  height: 100%;
  min-width: 16px;
  -webkit-app-region: drag;
}

.floating-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  -webkit-app-region: no-drag;
}

.floating-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 19px;
  height: 19px;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  opacity: 0.65;
  border-radius: 4px;
  cursor: pointer;
  transition:
    opacity 0.12s ease,
    background-color 0.12s ease;
  -webkit-app-region: no-drag;
}

.floating-btn:hover {
  opacity: 1;
  background-color: rgba(0, 0, 0, 0.08);
}

:global(.dark) .floating-btn:hover {
  background-color: rgba(255, 255, 255, 0.15);
}

.floating-btn.active {
  opacity: 1;
  background-color: rgba(0, 0, 0, 0.12);
}

:global(.dark) .floating-btn.active {
  background-color: rgba(255, 255, 255, 0.2);
}

.floating-btn.close-btn:hover {
  background-color: rgba(239, 68, 68, 0.2);
  color: #ef4444;
  opacity: 1;
}

/* ──────────────── 浮层弹窗通用 ──────────────── */
.popover-wrapper {
  position: relative;
  display: inline-flex;
}

.color-popover,
.settings-popover {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 100;
  background: #ffffff;
  color: #1e293b;
  border-radius: 8px;
  padding: 8px;
  box-shadow:
    0 4px 16px rgba(0, 0, 0, 0.18),
    0 0 0 1px rgba(0, 0, 0, 0.08);
  -webkit-app-region: no-drag;
}

:global(.dark) .color-popover,
:global(.dark) .settings-popover {
  background: #1e232b;
  color: #f1f5f9;
  box-shadow:
    0 4px 16px rgba(0, 0, 0, 0.35),
    0 0 0 1px rgba(255, 255, 255, 0.1);
}

.palette-grid {
  display: grid;
  grid-template-columns: repeat(4, 22px);
  gap: 6px;
}

.color-dot-btn {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid rgba(0, 0, 0, 0.15);
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    transform 0.1s ease,
    box-shadow 0.1s ease;
}

.color-dot-btn:hover {
  transform: scale(1.15);
}

.color-dot-btn.active {
  box-shadow: 0 0 0 2px #007aff;
  transform: scale(1.1);
}

.custom-color-btn {
  color: #475569;
  border: 1px dashed rgba(0, 0, 0, 0.3);
}

.hidden-color-picker {
  position: absolute;
  opacity: 0;
  pointer-events: none;
  width: 0;
  height: 0;
}

.settings-popover {
  width: 210px;
}

.settings-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 8px;
}

.settings-row-inline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.settings-label {
  font-size: 11px;
  font-weight: 500;
  opacity: 0.7;
}

.switch-btn {
  width: 28px;
  height: 16px;
  background: rgba(0, 0, 0, 0.15);
  border-radius: 8px;
  border: none;
  cursor: pointer;
  position: relative;
  transition: background 0.15s ease;
  padding: 0;
}

:global(.dark) .switch-btn {
  background: rgba(255, 255, 255, 0.2);
}

.switch-btn.active {
  background: #007aff;
}

.switch-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: white;
  transition: transform 0.15s ease;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
}

.switch-btn.active .switch-thumb {
  transform: translateX(12px);
}

.font-size-group {
  display: flex;
  background: rgba(0, 0, 0, 0.05);
  border-radius: 5px;
  padding: 2px;
  gap: 2px;
}

:global(.dark) .font-size-group {
  background: rgba(255, 255, 255, 0.08);
}

.size-chip {
  flex: 1;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 10.5px;
  padding: 3px 0;
  border-radius: 4px;
  cursor: pointer;
}

.size-chip.active {
  background: #ffffff;
  color: #007aff;
  font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}

:global(.dark) .size-chip.active {
  background: #2a313d;
  color: #38bdf8;
}

.opacity-slider-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.opacity-slider {
  flex: 1;
  accent-color: #007aff;
  height: 4px;
}

.opacity-val {
  font-size: 11px;
  min-width: 32px;
  text-align: right;
  opacity: 0.8;
}

.settings-divider {
  height: 1px;
  background: rgba(0, 0, 0, 0.06);
  margin: 6px 0;
}

:global(.dark) .settings-divider {
  background: rgba(255, 255, 255, 0.08);
}

.settings-action-bar {
  display: flex;
  justify-content: space-between;
  gap: 6px;
}

.settings-action-btn {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 11px;
  padding: 5px 8px;
  border-radius: 5px;
  border: none;
  background: rgba(0, 0, 0, 0.04);
  color: inherit;
  cursor: pointer;
}

.settings-action-btn:hover {
  background: rgba(0, 0, 0, 0.08);
}

:global(.dark) .settings-action-btn:hover {
  background: rgba(255, 255, 255, 0.12);
}

.settings-action-btn.danger {
  color: #ef4444;
}

.settings-action-btn.danger:hover {
  background: rgba(239, 68, 68, 0.12);
}

/* ──────────────── 便签内容主体（通顶绝对定位，高度100%固定，0抖动） ──────────────── */
.sticky-body {
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  padding: 30px 14px 14px 14px;
  overflow-y: auto;
  user-select: text;
}

.tiptap-wrapper {
  min-height: 100%;
}

.tiptap-wrapper :deep(.tiptap) {
  outline: none;
  min-height: 100%;
  line-height: 1.6;
  font-family: inherit;
  font-size: inherit;
  color: inherit;
}

.tiptap-wrapper :deep(.tiptap p.is-editor-empty:first-child::before) {
  content: attr(data-placeholder);
  float: left;
  color: inherit;
  opacity: 0.38;
  pointer-events: none;
  height: 0;
}

.tiptap-wrapper :deep(h1) {
  font-size: 1.35em;
  font-weight: 700;
  margin: 0.35em 0 0.25em;
  line-height: 1.3;
}

.tiptap-wrapper :deep(h2) {
  font-size: 1.2em;
  font-weight: 600;
  margin: 0.3em 0 0.2em;
  line-height: 1.3;
}

.tiptap-wrapper :deep(h3) {
  font-size: 1.08em;
  font-weight: 600;
  margin: 0.25em 0 0.15em;
}

.tiptap-wrapper :deep(p) {
  margin: 0.25em 0;
}

.tiptap-wrapper :deep(ul),
.tiptap-wrapper :deep(ol) {
  margin: 0.2em 0 0.2em 1.2em;
  padding: 0;
}

.tiptap-wrapper :deep(li) {
  margin: 0.15em 0;
}

.tiptap-wrapper :deep(blockquote) {
  margin: 0.35em 0;
  padding: 0 0.6em;
  border-left: 3px solid currentColor;
  opacity: 0.85;
}

.tiptap-wrapper :deep(code) {
  font-family: ui-monospace, Menlo, Monaco, Consolas, monospace;
  font-size: 0.88em;
  padding: 1px 4px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.08);
}

:global(.dark) .tiptap-wrapper :deep(code) {
  background: rgba(255, 255, 255, 0.12);
}

.tiptap-wrapper :deep(pre) {
  padding: 6px 8px;
  border-radius: 5px;
  background: rgba(0, 0, 0, 0.06);
  overflow-x: auto;
  margin: 0.35em 0;
}

:global(.dark) .tiptap-wrapper :deep(pre) {
  background: rgba(255, 255, 255, 0.08);
}

.tiptap-wrapper :deep(hr) {
  border: none;
  border-top: 1px solid rgba(0, 0, 0, 0.1);
  margin: 0.8em 0;
}

:global(.dark) .tiptap-wrapper :deep(hr) {
  border-top: 1px solid rgba(255, 255, 255, 0.12);
}

/* ──────────────── 历史便签抽屉样式 ──────────────── */
.floating-left-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  -webkit-app-region: no-drag;
}

.history-drawer {
  position: absolute;
  inset: 0;
  z-index: 80;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  color: #1e293b;
  box-shadow: 2px 0 16px rgba(0, 0, 0, 0.1);
}

:global(.dark) .history-drawer {
  background: rgba(28, 33, 40, 0.96);
  color: #f1f5f9;
  box-shadow: 2px 0 16px rgba(0, 0, 0, 0.3);
}

.history-header {
  padding: 10px 12px 8px;
  flex-shrink: 0;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  -webkit-app-region: drag;
}

:global(.dark) .history-header {
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.history-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}

.history-title {
  font-size: 12px;
  font-weight: 600;
  opacity: 0.9;
}

.history-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.06);
  font-weight: 500;
  opacity: 0.75;
}

:global(.dark) .history-badge {
  background: rgba(255, 255, 255, 0.1);
}

.drawer-close-btn {
  width: 20px;
  height: 20px;
  border-radius: 4px;
  border: none;
  background: transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0.6;
  color: inherit;
  transition: all 0.1s;
  -webkit-app-region: no-drag;
}

.drawer-close-btn:hover {
  opacity: 1;
  background: rgba(0, 0, 0, 0.08);
}

:global(.dark) .drawer-close-btn:hover {
  background: rgba(255, 255, 255, 0.12);
}

.history-search-row {
  position: relative;
  display: flex;
  align-items: center;
  background: rgba(0, 0, 0, 0.05);
  border-radius: 6px;
  padding: 0 8px;
  -webkit-app-region: no-drag;
}

:global(.dark) .history-search-row {
  background: rgba(255, 255, 255, 0.08);
}

.search-icon {
  opacity: 0.5;
  flex-shrink: 0;
}

.history-search-input {
  width: 100%;
  height: 26px;
  border: none;
  background: transparent;
  font-size: 11.5px;
  outline: none;
  padding-left: 6px;
  color: inherit;
}

.clear-search-btn {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: none;
  background: rgba(0, 0, 0, 0.15);
  color: #fff;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}

:global(.dark) .clear-search-btn {
  background: rgba(255, 255, 255, 0.2);
}

.history-list {
  flex: 1;
  overflow-y: auto;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  -webkit-app-region: no-drag;
}

.history-empty {
  text-align: center;
  padding: 30px 0;
  font-size: 11.5px;
  opacity: 0.5;
}

.history-item {
  position: relative;
  display: flex;
  border-radius: 7px;
  background: rgba(0, 0, 0, 0.03);
  padding: 8px;
  cursor: pointer;
  transition: all 0.12s ease;
  overflow: hidden;
  border: 1px solid transparent;
}

:global(.dark) .history-item {
  background: rgba(255, 255, 255, 0.04);
}

.history-item:hover {
  background: rgba(0, 0, 0, 0.06);
}

:global(.dark) .history-item:hover {
  background: rgba(255, 255, 255, 0.08);
}

.history-item.active {
  background: rgba(0, 122, 255, 0.08);
  border-color: rgba(0, 122, 255, 0.3);
}

:global(.dark) .history-item.active {
  background: rgba(10, 132, 255, 0.15);
  border-color: rgba(10, 132, 255, 0.4);
}

.item-color-bar {
  width: 4px;
  border-radius: 2px;
  margin-right: 8px;
  flex-shrink: 0;
}

.item-content-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.item-summary-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.item-summary {
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-current-tag {
  font-size: 9px;
  padding: 1px 4px;
  border-radius: 3px;
  background: #007aff;
  color: #fff;
  flex-shrink: 0;
}

.item-meta-line {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 10px;
  opacity: 0.6;
}

.item-actions {
  display: none;
  align-items: center;
  gap: 4px;
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  background: inherit;
  padding-left: 6px;
}

.history-item:hover .item-actions {
  display: flex;
}

.item-action-btn {
  width: 22px;
  height: 22px;
  border-radius: 4px;
  border: none;
  background: rgba(0, 0, 0, 0.08);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0.75;
  color: inherit;
  transition: all 0.1s;
}

:global(.dark) .item-action-btn {
  background: rgba(255, 255, 255, 0.12);
}

.item-action-btn:hover {
  opacity: 1;
  background: rgba(0, 0, 0, 0.14);
}

:global(.dark) .item-action-btn:hover {
  background: rgba(255, 255, 255, 0.2);
}

.item-action-btn.danger:hover {
  color: #ef4444;
  background: rgba(239, 68, 68, 0.15);
}

.history-footer {
  padding: 8px 10px;
  flex-shrink: 0;
  border-top: 1px solid rgba(0, 0, 0, 0.06);
  -webkit-app-region: no-drag;
}

:global(.dark) .history-footer {
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.footer-new-btn {
  width: 100%;
  height: 28px;
  border-radius: 6px;
  border: none;
  background: rgba(0, 0, 0, 0.06);
  color: inherit;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  font-size: 11.5px;
  font-weight: 500;
  transition: background-color 0.12s;
}

.footer-new-btn:hover {
  background: rgba(0, 0, 0, 0.1);
}

:global(.dark) .footer-new-btn {
  background: rgba(255, 255, 255, 0.08);
}

:global(.dark) .footer-new-btn:hover {
  background: rgba(255, 255, 255, 0.14);
}

/* 抽屉平滑滑入动效 */
.drawer-enter-active,
.drawer-leave-active {
  transition:
    transform 0.22s cubic-bezier(0.16, 1, 0.3, 1),
    opacity 0.2s ease;
}

.drawer-enter-from,
.drawer-leave-to {
  transform: translateX(-100%);
  opacity: 0;
}
</style>
