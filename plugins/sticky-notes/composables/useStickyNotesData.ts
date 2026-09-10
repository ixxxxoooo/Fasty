// @author ixxxxoooo
// 便签数据持久化：三级存储（pluginData + localStorage + fasty.db）与跨窗口同步

import type { StickyNoteItem, StickyNoteSettings } from '../constants';
import { computed, inject, onUnmounted, ref, watch } from 'vue';
import { createPluginDatabase } from '@/services/fasty-api';
import { STORAGE_SAVE_DEBOUNCE_MS } from '@/utils/constants';
import { logger } from '@/utils/logger';
import { createResourceScope } from '@/utils/resourceScope';
import { DEFAULT_SETTINGS, getNextRandomColor } from '../constants';
import { mergeNotePools, normalizeQueryParam, resolveStickyNotesQuery } from '../stickyNotesUtils';

export { mergeNotePools, normalizeQueryParam, resolveStickyNotesQuery } from '../stickyNotesUtils';

const database = createPluginDatabase('sticky-notes');

export const STORAGE_KEY = 'fasty-sticky-notes-data-v3';
export const SETTINGS_KEY = 'fasty-sticky-notes-settings-v3';

export interface UseStickyNotesDataOptions {
  route: { query?: Record<string, unknown> } | null
  applyNoteToEditor: (note?: StickyNoteItem) => void
}

export function useStickyNotesData(options: UseStickyNotesDataOptions) {
  const { route, applyNoteToEditor } = options;
  // eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
  const pluginData = inject<Record<string, any>>('pluginData', {});

  const allNotes = ref<Record<string, StickyNoteItem>>({});
  const currentNoteId = ref('');
  const deletedNotes: Record<string, number> = {};
  let saveQueue: Promise<unknown> = Promise.resolve();
  const saveError = ref(false);
  function mergeDeletions(remote: Record<string, number> = {}): void {
    for (const [id, timestamp] of Object.entries(remote)) deletedNotes[id] = Math.max(deletedNotes[id] ?? 0, timestamp);
  }
  function pruneDeleted(): void {
    for (const [id, timestamp] of Object.entries(deletedNotes)) {
      if ((allNotes.value[id]?.updatedAt ?? 0) <= timestamp)
        delete allNotes.value[id];
    }
  }
  function deleteStoredNote(id: string): void {
    deletedNotes[id] = Date.now();
    delete allNotes.value[id];
  }
  const settings = ref<StickyNoteSettings>({ ...DEFAULT_SETTINGS });

  const currentNote = computed<StickyNoteItem | undefined>(() => {
    if (!currentNoteId.value)
      return undefined;
    return allNotes.value[currentNoteId.value];
  });

  async function broadcastSync() {
    try {
      const { emit } = await import('@tauri-apps/api/event');
      await emit('sticky-notes:sync', { lastActiveId: currentNoteId.value });
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '广播同步失败（非 Tauri 环境可忽略）', e);
    }
  }

  async function saveAllData(shouldBroadcast = true, lastActiveIdOverride?: string) {
    try {
      const latest = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      mergeDeletions(latest.deletedNotes);
      allNotes.value = mergeNotePools(latest.notes, allNotes.value);
      pruneDeleted();
    }
    catch (error: unknown) {
      logger.warn('StickyNotes', '合并存储快照失败', error);
    }
    let durable = false;
    const payload = {
      notes: allNotes.value,
      deletedNotes,
      lastActiveId: lastActiveIdOverride ?? currentNoteId.value,
    };
    pluginData.stickyNotes = payload;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings.value));
      durable = true;
    }
    catch (e: unknown) {
      logger.warn('StickyNotes', 'localStorage 保存失败', e);
    }
    try {
      const notesJson = JSON.stringify(payload);
      const settingsJson = JSON.stringify(settings.value);
      const write = saveQueue
        .catch(() => undefined)
        .then(async () => {
          await database.put('notes_v3', notesJson);
          await database.put('settings_v3', settingsJson);
        });
      saveQueue = write;
      await write;
      durable = true;
    }
    catch (e: unknown) {
      logger.warn('StickyNotes', 'SQLite 保存失败', e);
    }
    saveError.value = !durable;
    if (shouldBroadcast && durable) {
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
        const dbSettings = await database.get('settings_v3');
        if (dbSettings && typeof dbSettings === 'string') {
          settings.value = { ...DEFAULT_SETTINGS, ...JSON.parse(dbSettings) };
        }
      }
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '加载设置失败，使用默认配置', e);
      settings.value = { ...DEFAULT_SETTINGS };
    }

    // 2. 读取所有便签池（pluginData / localStorage / SQLite 按 updatedAt 合并，避免陈旧 pluginData 挡住新色）
    let pluginNotes: Record<string, StickyNoteItem> = {};
    let localNotes: Record<string, StickyNoteItem> = {};
    let dbNotes: Record<string, StickyNoteItem> = {};
    let lastId = '';
    let localLastId = '';

    if (pluginData.stickyNotes?.notes && typeof pluginData.stickyNotes.notes === 'object') {
      pluginNotes = pluginData.stickyNotes.notes as Record<string, StickyNoteItem>;
      mergeDeletions(pluginData.stickyNotes.deletedNotes);
      lastId = (pluginData.stickyNotes.lastActiveId as string) || '';
    }

    try {
      const localData = localStorage.getItem(STORAGE_KEY);
      if (localData) {
        const parsed = JSON.parse(localData) as {
          notes?: Record<string, StickyNoteItem>
          lastActiveId?: string
          deletedNotes?: Record<string, number>
        };
        mergeDeletions(parsed.deletedNotes);
        if (parsed.notes && typeof parsed.notes === 'object') {
          localNotes = parsed.notes;
          localLastId = parsed.lastActiveId || '';
        }
      }
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '从 localStorage 加载便签失败', e);
    }

    try {
      const dbData = await database.get('notes_v3');
      if (dbData && typeof dbData === 'string') {
        const parsed = JSON.parse(dbData) as {
          notes?: Record<string, StickyNoteItem>
          lastActiveId?: string
          deletedNotes?: Record<string, number>
        };
        mergeDeletions(parsed.deletedNotes);
        if (parsed.notes && typeof parsed.notes === 'object') {
          dbNotes = parsed.notes;
          if (parsed.lastActiveId && !lastId)
            lastId = parsed.lastActiveId;
        }
      }
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '从 SQLite 加载便签失败', e);
    }

    // localStorage 通常最新（父窗 saveAllData 同步写入），放最后以同 updatedAt 时胜出
    const loadedNotes = mergeNotePools(dbNotes, pluginNotes, localNotes);
    if (localLastId)
      lastId = localLastId;

    allNotes.value = loadedNotes;
    pruneDeleted();

    // 3. 确定当前窗口展示哪张便签（含 hash query 兜底）
    const { blank, noteId: queryNoteId, color: queryColor } = resolveStickyNotesQuery(route);
    const isBlank = blank === '1';

    if (isBlank && queryNoteId) {
      // 优先 URL color → 父窗口已写入的色 → 再随机，避免丢色后回落经典黄
      const existingColor = allNotes.value[queryNoteId]?.colorId;
      const freshColor = queryColor || existingColor || getNextRandomColor(existingColor);
      const now = Date.now();
      const freshNote: StickyNoteItem = {
        id: queryNoteId,
        content: '',
        colorId: freshColor,
        createdAt: allNotes.value[queryNoteId]?.createdAt ?? now,
        updatedAt: now,
      };
      allNotes.value[queryNoteId] = freshNote;
      currentNoteId.value = queryNoteId;
      void saveAllData();
    }
    else if (queryNoteId && allNotes.value[queryNoteId]) {
      currentNoteId.value = queryNoteId;
    }
    else if (queryNoteId) {
      const fallbackNote: StickyNoteItem = {
        id: queryNoteId,
        content: '',
        colorId: queryColor || getNextRandomColor(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      allNotes.value[queryNoteId] = fallbackNote;
      currentNoteId.value = queryNoteId;
      void saveAllData();
    }
    else {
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
          const now = Date.now();
          const initialId = `note-${now}`;
          const initialNote: StickyNoteItem = {
            id: initialId,
            content: `# 欢迎使用便签 📝\n\n- 所见即所得 Markdown 极简输入\n- 打字时打 **粗体** 或 # 标题 即可自动排版\n- 按 **⌘N** 新建一个独立的便签小窗\n- 标题栏悬浮于上层，不挤占内容区高度\n- 默认桌面置顶与半透明自适应`,
            colorId: getNextRandomColor(),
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

  const syncResources = createResourceScope();

  /** 合并远端同步的便签数据，仅在新版本时更新当前编辑项 */
  function mergeRemoteNotes(parsed: {
    notes?: Record<string, StickyNoteItem>
    deletedNotes?: Record<string, number>
  }): void {
    if (!parsed.notes || typeof parsed.notes !== 'object')
      return;

    const local = currentNote.value;
    const remote = parsed.notes[currentNoteId.value];
    mergeDeletions(parsed.deletedNotes);
    allNotes.value = mergeNotePools(parsed.notes, allNotes.value);
    pruneDeleted();
    if (!currentNote.value && local) {
      currentNoteId.value = Object.keys(allNotes.value)[0] ?? '';
      applyNoteToEditor(currentNote.value ?? { ...local, content: '' });
      return;
    }
    if (!remote || (local && remote.updatedAt <= local.updatedAt))
      return;
    if (!local || remote.content !== local.content)
      applyNoteToEditor(remote);
  }

  async function setupSyncListener() {
    try {
      const { listen } = await import('@tauri-apps/api/event');
      const unlisten = await listen('sticky-notes:sync', () => {
        if (syncResources.disposed)
          return;
        const localData = localStorage.getItem(STORAGE_KEY);
        if (!localData)
          return;

        try {
          mergeRemoteNotes(JSON.parse(localData));
        }
        catch (e: unknown) {
          logger.debug('StickyNotes', '解析同步数据失败', e);
        }
      });
      syncResources.add(unlisten);
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '设置同步监听失败（非 Tauri 环境可忽略）', e);
    }
  }

  function cleanupSyncListener() {
    syncResources.dispose();
  }

  let settingsSaveTimer: ReturnType<typeof setTimeout> | undefined;
  watch(
    settings,
    () => {
      clearTimeout(settingsSaveTimer);
      settingsSaveTimer = setTimeout(() => {
        void saveAllData();
      }, STORAGE_SAVE_DEBOUNCE_MS);
    },
    { deep: true },
  );

  watch(
    () => normalizeQueryParam(route?.query?.noteId),
    (newId) => {
      if (newId && allNotes.value[newId]) {
        currentNoteId.value = newId;
        applyNoteToEditor(allNotes.value[newId]);
      }
    },
  );

  onUnmounted(() => {
    clearTimeout(settingsSaveTimer);
    cleanupSyncListener();
    void saveAllData(false);
  });

  return {
    allNotes,
    deleteStoredNote,
    saveError,
    currentNoteId,
    currentNote,
    settings,
    saveAllData,
    loadAllData,
    broadcastSync,
    setupSyncListener,
    cleanupSyncListener,
  };
}

export type StickyNotesDataReturn = ReturnType<typeof useStickyNotesData>;
