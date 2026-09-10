// @author ixxxxoooo
// 便签数据持久化：三级存储（pluginData + localStorage + fasty.db）与跨窗口同步

import type { StickyNoteItem, StickyNoteSettings } from '../constants';
import { computed, inject, onUnmounted, ref, watch } from 'vue';
import { fasty } from '@/services/fasty-api';
import { STORAGE_SAVE_DEBOUNCE_MS } from '@/utils/constants';
import { logger } from '@/utils/logger';
import { DEFAULT_SETTINGS, getNextRandomColor } from '../constants';

export const STORAGE_KEY = 'fasty-sticky-notes-data-v3';
export const SETTINGS_KEY = 'fasty-sticky-notes-settings-v3';

export interface StickyNotesRouteQuery {
  blank?: string
  noteId?: string
  color?: string
}

export interface UseStickyNotesDataOptions {
  route: { query?: Record<string, unknown> } | null
  applyNoteToEditor: (note?: StickyNoteItem) => void
}

/** 将 vue-router query 值规范为单一字符串 */
export function normalizeQueryParam(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0)
    return value;
  if (Array.isArray(value)) {
    const first = value.find((v): v is string => typeof v === 'string' && v.length > 0);
    return first;
  }
  return undefined;
}

/**
 * 解析新建便签窗口携带的 query。
 * 优先读 vue-router；若独立窗口偶发 route/query 未就绪，则从 location.hash 兜底，
 * 确保 blank/color/noteId 不丢失（否则会回退到上一张便签，看起来「没有随机色」）。
 */
export function resolveStickyNotesQuery(
  route: { query?: Record<string, unknown> } | null | undefined,
): StickyNotesRouteQuery {
  const fromRoute: StickyNotesRouteQuery = {
    blank: normalizeQueryParam(route?.query?.blank),
    noteId: normalizeQueryParam(route?.query?.noteId),
    color: normalizeQueryParam(route?.query?.color),
  };
  if (fromRoute.noteId || fromRoute.blank === '1' || fromRoute.color)
    return fromRoute;

  if (typeof window === 'undefined')
    return fromRoute;

  const hash = window.location.hash || '';
  const qIndex = hash.indexOf('?');
  if (qIndex < 0)
    return fromRoute;

  const params = new URLSearchParams(hash.slice(qIndex + 1));
  return {
    blank: params.get('blank') || undefined,
    noteId: params.get('noteId') || undefined,
    color: params.get('color') || undefined,
  };
}

export function useStickyNotesData(options: UseStickyNotesDataOptions) {
  const { route, applyNoteToEditor } = options;
  // eslint-disable-next-line ts/no-explicit-any -- pluginData 为宿主注入的动态存储容器
  const pluginData = inject<Record<string, any>>('pluginData', {});

  const allNotes = ref<Record<string, StickyNoteItem>>({});
  const currentNoteId = ref('');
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
    const payload = {
      notes: allNotes.value,
      lastActiveId: lastActiveIdOverride ?? currentNoteId.value,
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
    catch (e: unknown) {
      logger.debug('StickyNotes', '加载设置失败，使用默认配置', e);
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
      catch (e: unknown) {
        logger.debug('StickyNotes', '从 localStorage 加载便签失败', e);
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
      catch (e: unknown) {
        logger.debug('StickyNotes', '从 SQLite 加载便签失败', e);
      }
    }

    allNotes.value = loadedNotes;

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

  let unlistenSync: (() => void) | null = null;

  /** 合并远端同步的便签数据，仅在新版本时更新当前编辑项 */
  function mergeRemoteNotes(parsed: { notes?: Record<string, StickyNoteItem> }): void {
    if (!parsed.notes || typeof parsed.notes !== 'object')
      return;

    allNotes.value = parsed.notes;

    const noteId = currentNoteId.value;
    if (!noteId || !parsed.notes[noteId])
      return;

    const remote = parsed.notes[noteId];
    const local = currentNote.value;
    if (!local || remote.updatedAt <= local.updatedAt)
      return;

    local.colorId = remote.colorId;
    local.customColor = remote.customColor;
    if (remote.content === local.content)
      return;

    local.content = remote.content;
    applyNoteToEditor(remote);
  }

  async function setupSyncListener() {
    try {
      const { listen } = await import('@tauri-apps/api/event');
      unlistenSync = await listen('sticky-notes:sync', () => {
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
    }
    catch (e: unknown) {
      logger.debug('StickyNotes', '设置同步监听失败（非 Tauri 环境可忽略）', e);
    }
  }

  function cleanupSyncListener() {
    unlistenSync?.();
    unlistenSync = null;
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
