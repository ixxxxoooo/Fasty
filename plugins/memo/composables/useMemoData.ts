// @author ixxxxoooo
// 备忘数据：列表 CRUD、三级持久化、自动保存与 TTS 朗读

import type { MemoNote, MemoSaveStatus } from '../types';
import { invoke } from '@tauri-apps/api/core';
import { computed, inject, ref, watch } from 'vue';
import { createPluginDatabase, fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { AUTO_SAVE_DEBOUNCE_MS, MEMO_BACKUP_STORAGE_KEY, SIDEBAR_COLLAPSED_KEY } from '../constants';
import { stripMarkdown } from '../memoUtils';

const database = createPluginDatabase('memo');

export interface UseMemoDataOptions {
  /** 获取过滤后的笔记列表（删除/切换时用于确定下一选中项） */
  getFilteredNotes: () => MemoNote[]
  /** 强制提取当前编辑器内容至笔记（由 useMemoEditor 延迟注入） */
  flushCurrentEditorToNote: () => void
}

export function useMemoData(options: UseMemoDataOptions) {
  const { getFilteredNotes, flushCurrentEditorToNote } = options;

  // eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
  const rawPluginData = inject<any>('pluginData');

  const notes = ref<MemoNote[]>([]);
  const activeId = ref<string | null>(null);
  const saveStatus = ref<MemoSaveStatus>('saved');
  const lastSavedTime = ref('');
  const isDirty = ref(false);
  const isSpeaking = ref(false);

  let saveSequence = 0;
  let editRevision = 0;
  let writeQueue: Promise<unknown> = Promise.resolve();
  let autoSaveDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  /** 获取宿主注入的插件存储容器（兼容普通 reactive 对象与 Ref） */
  // eslint-disable-next-line ts/no-explicit-any -- pluginData 动态存储容器返回类型
  function getStorage(): Record<string, any> | null {
    if (!rawPluginData)
      return null;
    return ('value' in rawPluginData ? rawPluginData.value : rawPluginData) ?? null;
  }

  /** 侧边栏折叠状态与持久化 */
  const isSidebarCollapsed = ref(false);

  try {
    const saved = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    if (saved !== null) {
      isSidebarCollapsed.value = saved === 'true';
    }
  }
  catch (e: unknown) {
    logger.warn('memo', '读取侧边栏折叠状态失败', e);
  }

  function toggleSidebar(): void {
    isSidebarCollapsed.value = !isSidebarCollapsed.value;
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(isSidebarCollapsed.value));
    }
    catch (e: unknown) {
      logger.warn('memo', '保存侧边栏折叠状态失败', e);
    }
  }

  /** 当前选中的备忘录 */
  const activeNote = computed(() => notes.value.find(n => n.id === activeId.value) ?? null);

  /** 统计当前正文字符数（去除多余空白字符） */
  const contentLength = computed(() => {
    if (!activeNote.value?.content)
      return 0;
    return activeNote.value.content.replace(/\s+/g, '').length;
  });

  /** 同步写入宿主 pluginData（供独立窗口分离与宿主响应式监听） */
  function syncToStorage(): void {
    const storage = getStorage();
    if (storage) {
      storage.notes = notes.value;
    }
  }

  /** 加载持久化数据（三级容灾：pluginData -> SQLite -> localStorage） */
  async function loadData(): Promise<void> {
    const storage = getStorage();
    if (storage && Array.isArray(storage.notes) && storage.notes.length > 0) {
      notes.value = storage.notes;
      return;
    }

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
    catch (e: unknown) {
      logger.debug('memo', '从 SQLite 加载数据失败，尝试 localStorage', e);
    }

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
    catch (e: unknown) {
      logger.debug('memo', '从 localStorage 加载数据失败', e);
    }
  }

  /** 立即强刷盘持久化数据（直写 SQLite + localStorage + pluginData） */
  async function saveDataNow(): Promise<void> {
    flushCurrentEditorToNote();
    const sequence = ++saveSequence;
    const revision = editRevision;
    saveStatus.value = 'saving';
    let durable = false;
    const payload = JSON.parse(JSON.stringify(notes.value));

    const storage = getStorage();
    if (storage) {
      storage.notes = payload;
    }

    try {
      localStorage.setItem(MEMO_BACKUP_STORAGE_KEY, JSON.stringify(payload));
      durable = true;
    }
    catch (e: unknown) {
      logger.warn('memo', 'localStorage 保存失败', e);
    }

    try {
      const write = writeQueue
        .catch(() => undefined)
        .then(() => invoke('db_put', { pluginId: 'memo', key: 'data', value: JSON.stringify({ notes: payload }) }));
      writeQueue = write;
      await write;
      durable = true;
    }
    catch (e: unknown) {
      try {
        await database.put('data', JSON.stringify({ notes: payload }));
        durable = true;
      }
      catch (fallbackErr: unknown) {
        logger.warn('memo', 'SQLite 保存失败', fallbackErr);
      }
    }

    if (sequence !== saveSequence || revision !== editRevision)
      return;
    if (!durable) {
      isDirty.value = true;
      saveStatus.value = 'unsaved';
      return;
    }
    isDirty.value = false;
    saveStatus.value = 'saved';
    const now = new Date();
    lastSavedTime.value = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  /** 计划 3 秒自动保存（防抖） */
  function scheduleAutoSave(): void {
    editRevision++;
    isDirty.value = true;
    saveStatus.value = 'unsaved';
    if (autoSaveDebounceTimer) {
      clearTimeout(autoSaveDebounceTimer);
    }
    autoSaveDebounceTimer = setTimeout(() => {
      void saveDataNow();
    }, AUTO_SAVE_DEBOUNCE_MS);
  }

  /** 更新备忘录字段（允许标题完全删空，绝不强制覆盖回写） */
  function touchNote(note: MemoNote): void {
    note.updatedAt = Date.now();
    syncToStorage();
    scheduleAutoSave();
  }

  /** 新增备忘录 */
  function addNote(): void {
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
  function deleteNote(id: string): void {
    notes.value = notes.value.filter(n => n.id !== id);
    if (activeId.value === id) {
      activeId.value = getFilteredNotes()[0]?.id ?? null;
    }
    isDirty.value = true;
    void saveDataNow();
  }

  /** 选中备忘录（切换前先强制提交当前笔记内容并立即落盘，杜绝丢数据与覆写） */
  function selectNote(id: string): void {
    if (activeId.value === id)
      return;
    flushCurrentEditorToNote();
    if (isDirty.value) {
      void saveDataNow();
    }
    activeId.value = id;
  }

  /** 朗读当前备忘录内容（剥离 Markdown 标记后朗读纯文本） */
  async function speakNote(): Promise<void> {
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
    catch (e: unknown) {
      logger.warn('memo', 'TTS 朗读失败', e);
    }
    finally {
      isSpeaking.value = false;
    }
  }

  /** 页面卸载或关闭前极速备份并提交 */
  function handleBeforeUnload(): void {
    flushCurrentEditorToNote();
    const payload = JSON.parse(JSON.stringify(notes.value));
    try {
      localStorage.setItem(MEMO_BACKUP_STORAGE_KEY, JSON.stringify(payload));
    }
    catch (e: unknown) {
      logger.warn('memo', '卸载前 localStorage 备份失败', e);
    }
    void saveDataNow();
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
    { deep: true, flush: 'sync' },
  );

  function clearAutoSaveDebounceTimer(): void {
    if (autoSaveDebounceTimer) {
      clearTimeout(autoSaveDebounceTimer);
      autoSaveDebounceTimer = null;
    }
  }

  return {
    notes,
    activeId,
    activeNote,
    saveStatus,
    lastSavedTime,
    isDirty,
    isSpeaking,
    isSidebarCollapsed,
    contentLength,
    loadData,
    saveDataNow,
    syncToStorage,
    touchNote,
    addNote,
    deleteNote,
    selectNote,
    speakNote,
    toggleSidebar,
    handleBeforeUnload,
    clearAutoSaveDebounceTimer,
  };
}

export type MemoDataReturn = ReturnType<typeof useMemoData>;
