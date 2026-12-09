// @author ixxxxoooo
// 跨层可靠性回归：真实业务模块配合可控 IPC 时序。
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, ref } from 'vue';
import i18n from '@/locales';
import { dbApi } from '@/services/api-registry/categories/db';
import { createPluginBridge } from '@/services/plugin-bridge';
import { canForwardPluginEvent } from '@/services/plugin-event-policy';
import { useSearchStore } from '@/stores/search';
import { usePluginSubInput } from '@/views/plugins/composables/usePluginSubInput';
import { useScreenshotOcr as useEditorOcr } from '@/views/tools/composables/useScreenshotOcr';
import { createEmptyData } from '../../plugins/ai-chat/aiChatStore';
import { useAiChatStream } from '../../plugins/ai-chat/composables/useAiChatStream';
import { useClipboardHistoryData } from '../../plugins/clipboard-history/composables/useClipboardHistoryData';

import { useMemoData } from '../../plugins/memo/composables/useMemoData';
import { useOcrRecognition } from '../../plugins/ocr/composables/useOcrRecognition';
import { STORAGE_KEY, useStickyNotesData } from '../../plugins/sticky-notes/composables/useStickyNotesData';

const mock = vi.hoisted(() => ({
  invoke: vi.fn().mockResolvedValue(false),
  databasePut: vi.fn().mockResolvedValue(undefined),
  handlers: new Map<string, (event: { payload: unknown }) => void>(),
  recognize: vi.fn(),
  chatStream: vi.fn(),
  history: vi.fn(),
  search: vi.fn(),
  lookup: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mock.invoke, Channel: class {}, convertFileSrc: (p: string) => p }));
vi.mock('@tauri-apps/api/event', () => ({
  emit: vi.fn().mockResolvedValue(undefined),
  listen: vi.fn(async (name, callback) => {
    mock.handlers.set(name, callback);
    return () => mock.handlers.delete(name);
  }),
}));
vi.mock('@/services/fasty-api', () => ({
  createPluginDatabase: () => ({ get: vi.fn().mockResolvedValue(null), put: mock.databasePut }),
  fasty: {
    db: { get: vi.fn().mockResolvedValue(null), put: vi.fn().mockResolvedValue(undefined) },
    ocr: { recognize: mock.recognize },
    ai: { chatStream: mock.chatStream },
    setSubInputValue: vi.fn().mockResolvedValue(undefined),
    onFastyEvent: vi.fn(async (name: string, callback: (payload: unknown) => void) => {
      mock.handlers.set(name, (event: { payload: unknown }) => callback(event.payload));
      return () => mock.handlers.delete(name);
    }),
    emitFastyEvent: vi.fn().mockResolvedValue(undefined),
    clipboard: {
      getHistory: mock.history,
      search: vi.fn().mockResolvedValue([]),
      getFavorites: vi.fn().mockResolvedValue([]),
    },
  },
}));
vi.mock('@/services/tauri', () => ({
  getClipboardHistory: mock.history,
  searchClipboard: vi.fn(),
  getClipboardFavorites: vi.fn(),
  searchItems: mock.search,
  matchContentAll: vi.fn().mockResolvedValue([]),
  dictLookup: mock.lookup,
  calculate: vi.fn(),
}));
vi.mock('@/composables/usePluginRuntimeSettings', () => ({ getPluginRtSetting: vi.fn().mockResolvedValue(true) }));

function deferred<T extends object | null>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
const wrappers: ReturnType<typeof mount>[] = [];
function harness<T extends object>(factory: () => T): T {
  let api!: T;
  wrappers.push(
    mount(
      defineComponent({
        setup() {
          api = factory();
          return () => null;
        },
      }),
      {
        global: { plugins: [i18n], provide: { pluginData: {} } },
      },
    ),
  );
  return api;
}
beforeEach(() => {
  vi.clearAllMocks();
  mock.invoke.mockReset().mockResolvedValue(false);
  mock.databasePut.mockReset().mockResolvedValue(undefined);
  mock.handlers.clear();
  localStorage.clear();
  setActivePinia(createPinia());
});
afterEach(() => {
  wrappers.splice(0).forEach(w => w.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('reliability regressions', () => {
  it('dB contract rejects obsolete three-argument calls', () => {
    expect(() => dbApi['db.put'].mapArgs('sticky-notes', 'notes_v3', '{"notes":[]}')).toThrow();
    expect(() => dbApi['db.get'].mapArgs('sticky-notes', 'notes_v3')).toThrow();
    expect(dbApi['db.put'].mapArgs('notes_v3', '{"notes":[]}')).toEqual({ key: 'notes_v3', value: '{"notes":[]}' });
  });
  it('sticky sync updates the editor with newer content', async () => {
    const apply = vi.fn();
    const api = harness(() => useStickyNotesData({ route: null, applyNoteToEditor: apply }));
    const note = { id: 'note-1', content: 'old', updatedAt: 1, createdAt: 1, colorId: 'yellow' };
    api.allNotes.value = { 'note-1': note };
    api.currentNoteId.value = 'note-1';
    await api.setupSyncListener();
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ notes: { 'note-1': { ...note, content: 'new', updatedAt: 2 } } }),
    );
    mock.handlers.get('sticky-notes:sync')!({ payload: {} });
    expect(api.currentNote.value?.content).toBe('new');
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({ content: 'new' }));
  });
  it('deleted sticky notes cannot be resurrected by an old storage snapshot', async () => {
    const api = harness(() => useStickyNotesData({ route: null, applyNoteToEditor: vi.fn() }));
    const note = { id: 'deleted', content: 'old', updatedAt: 1, createdAt: 1, colorId: 'yellow' };
    api.allNotes.value = { deleted: note };
    api.deleteStoredNote('deleted');
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ notes: { deleted: note } }));
    await api.saveAllData(false);
    expect(api.allNotes.value.deleted).toBeUndefined();
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.deletedNotes.deleted).toBeGreaterThan(1);
    expect(saved.notes.deleted).toBeUndefined();
  });
  it('only forwards sub-input and streaming events to the owner', async () => {
    for (const event of [
      'sub-input-change',
      'ws-message',
      'sse-event',
      'download-progress',
      'speed-test-progress',
      'notification-click',
      'reminder-fired',
    ]) {
      expect(await canForwardPluginEvent('a', event, { pluginId: 'a' })).toBe(true);
      expect(await canForwardPluginEvent('a', event, { pluginId: 'b' })).toBe(false);
      expect(await canForwardPluginEvent('a', event, {})).toBe(false);
    }
  });
  it('setting-changed requires settings.read and hides sensitive keys', async () => {
    mock.invoke.mockResolvedValue(true);
    expect(await canForwardPluginEvent('a', 'setting-changed', { key: 'theme', value: 'dark' })).toBe(true);
    expect(await canForwardPluginEvent('a', 'setting-changed', { key: 'ai_api_key', value: 'secret' })).toBe(false);
    expect(await canForwardPluginEvent('a', 'setting-changed', {})).toBe(false);
    mock.invoke.mockResolvedValue(false);
    expect(await canForwardPluginEvent('a', 'setting-changed', { key: 'theme', value: 'dark' })).toBe(false);
  });
  it('a completed older save does not mark newer memo edits as saved', async () => {
    const write = deferred<object>();
    mock.invoke.mockImplementation((command: string) => (command === 'db_put' ? write.promise : Promise.resolve(null)));
    const api = harness(() => useMemoData({ getFilteredNotes: () => [], flushCurrentEditorToNote: vi.fn() }));
    api.notes.value = [{ id: 'memo', title: 'first', content: '', pinned: false, updatedAt: 1 }];
    const saving = api.saveDataNow();
    await flushPromises();
    api.notes.value[0].title = 'second';
    write.resolve({});
    await saving;
    expect(api.isDirty.value).toBe(true);
    expect(api.saveStatus.value).toBe('unsaved');
    api.clearAutoSaveDebounceTimer();
  });
  it('reports unsaved state when both durable storage paths fail', async () => {
    const failure = new Error('synthetic storage unavailable');
    vi.stubGlobal('localStorage', {
      getItem: vi.fn().mockReturnValue(null),
      setItem: vi.fn().mockImplementation(() => {
        throw failure;
      }),
      removeItem: vi.fn(),
      clear: vi.fn(),
      key: vi.fn(),
      length: 0,
    });
    mock.invoke.mockRejectedValue(failure);
    mock.databasePut.mockRejectedValue(failure);
    const memo = harness(() => useMemoData({ getFilteredNotes: () => [], flushCurrentEditorToNote: vi.fn() }));
    await memo.saveDataNow();
    expect(memo.isDirty.value).toBe(true);
    expect(memo.saveStatus.value).toBe('unsaved');
    const sticky = harness(() => useStickyNotesData({ route: null, applyNoteToEditor: vi.fn() }));
    await sticky.saveAllData(false);
    expect(sticky.saveError.value).toBe(true);
  });
  it('external bridge requires clipboard permission', async () => {
    const post = vi.fn();
    const iframe = { contentWindow: { postMessage: post } } as unknown as HTMLIFrameElement;
    const cleanup = createPluginBridge(iframe, 'unprivileged-plugin');
    await flushPromises();
    mock.handlers.get('clipboard-change')?.({ payload: { content: 'synthetic clipboard text' } });
    await flushPromises();
    expect(post).not.toHaveBeenCalledWith(
      { type: 'fasty-event', event: 'clipboard-change', payload: { content: 'synthetic clipboard text' } },
      '*',
    );
    expect(mock.invoke).toHaveBeenCalledWith(
      'check_plugin_permission',
      expect.objectContaining({ permission: 'clipboard.read' }),
    );
    cleanup();
  });
  it('bridge teardown cancels pending listener setup', async () => {
    const iframe = { contentWindow: { postMessage: vi.fn() } } as unknown as HTMLIFrameElement;
    const cleanup = createPluginBridge(iframe, 'test');
    cleanup();
    await flushPromises();
    expect(mock.handlers.size).toBe(0);
  });
  it('sub-input listeners filter other plugins and clean up pending registrations', async () => {
    const api = harness(() =>
      usePluginSubInput(
        key => key,
        () => 'owner',
      ),
    );
    await api.setupSubInputListeners();
    mock.handlers.get('sub-input-set-value')!({ payload: { pluginId: 'other', text: 'private' } });
    expect(api.subInputValue.value).toBe('');
    mock.handlers.get('sub-input-set-value')!({ payload: { pluginId: 'owner', text: 'own input' } });
    expect(api.subInputValue.value).toBe('own input');
    api.cleanupSubInputListeners();
    const late = harness(() =>
      usePluginSubInput(
        key => key,
        () => 'late',
      ),
    );
    const registration = late.setupSubInputListeners();
    late.cleanupSubInputListeners();
    await registration;
    expect(mock.handlers.size).toBe(0);
  });
  it('changing screenshot input invalidates an in-flight OCR response', async () => {
    const pending = deferred<{ text: string, blocks: [] }>();
    mock.recognize.mockReturnValue(pending.promise);
    const path = ref('first.png');
    const api = harness(() => useEditorOcr({ editFilePath: path, showCopied: vi.fn() }));
    const recognition = api.runOcr();
    path.value = 'second.png';
    pending.resolve({ text: 'old text', blocks: [] });
    await recognition;
    expect(api.ocrText.value).toBe('');
    expect(api.isOcrBusy.value).toBe(false);
  });
  it('launcher publishes local results before dictionary completion', async () => {
    vi.useFakeTimers();
    const dict = deferred<null>();
    mock.lookup.mockReturnValue(dict.promise);
    mock.search.mockResolvedValue([{ id: 'app-result' }]);
    const store = useSearchStore();
    store.query = 'chrome';
    await vi.advanceTimersByTimeAsync(200);
    expect(mock.search).toHaveBeenCalledWith('chrome');
    expect(store.results).toHaveLength(1);
    dict.resolve(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.results).toHaveLength(1);
    store.$dispose();
  });
  it('clipboard ignores late responses for an old category', async () => {
    const older = deferred<unknown[]>();
    const newer = deferred<unknown[]>();
    mock.history.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    const api = harness(useClipboardHistoryData);
    const a = api.loadEntries();
    api.activeCategory.value = 'image';
    const b = api.loadEntries();
    newer.resolve([{ id: 2, content_type: 'image' }]);
    await b;
    older.resolve([{ id: 1, content_type: 'text' }]);
    await a;
    expect(api.activeCategory.value).toBe('image');
    expect(api.entries.value[0].content_type).toBe('image');
  });
  it('oCR clear invalidates in-flight recognition', async () => {
    const result = deferred<{ text: string, blocks: [] }>();
    mock.recognize.mockReturnValue(result.promise);
    const api = harness(() => useOcrRecognition());
    api.imagePath.value = '/synthetic-image.png';
    const pending = api.doRecognize();
    api.clearResult();
    result.resolve({ text: 'stale OCR result', blocks: [] });
    await pending;
    expect(api.imagePath.value).toBe('');
    expect(api.fullText.value).toBe('');
  });
  it('aI invoke rejection releases the composer', async () => {
    const failed = Object.assign(Promise.reject(new Error('synthetic IPC failure')), { abort: vi.fn() });
    // 探针接住拒绝以便检查 UI；生产调用方缺少这个处理。
    void failed.catch(() => undefined);
    mock.chatStream.mockReturnValue(failed);
    const busy = ref(false);
    const api = harness(() =>
      useAiChatStream({
        data: ref(createEmptyData()),
        inputText: ref('hello'),
        selectedModel: ref('test'),
        reasoningEnabled: ref(false),
        aiConfig: ref({ enabled: true, provider: 'test', model: 'test', has_api_key: true }),
        isStreaming: busy,
        followScroll: ref(true),
        followReasoningScroll: ref(true),
        scrollToBottom: vi.fn(),
        t: i18n.global.t,
      }),
    );
    await api.sendMessage();
    expect(busy.value).toBe(false);
    api.stopGeneration();
    expect(busy.value).toBe(false);
  });
});
