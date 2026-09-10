// @author ixxxxoooo
// 自动粘贴、内容匹配、结果导航的跨层回归测试。
import type { ContentMatchResult } from '@/types';
import { createPinia, disposePinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getClipboardHistory, matchContentAll, searchItems } from '@/services/tauri';
import { useSearchStore } from '@/stores/search';
import { useSettingsStore } from '@/stores/settings';
import { openPluginPage } from '@/utils/openPlugin';
import { useLauncherActivation } from '@/views/launcher/composables/useLauncherActivation';
import { useLauncherAutoPasteClear } from '@/views/launcher/composables/useLauncherAutoPasteClear';

vi.mock('@/services/tauri', () => ({
  getClipboardHistory: vi.fn(),
  matchContentAll: vi.fn(),
  searchItems: vi.fn(),
  calculate: vi.fn().mockResolvedValue({ success: false }),
  dictLookup: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/utils/openPlugin', () => ({ openPluginPage: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/stores/recent', () => ({ useRecentStore: () => ({ record: vi.fn() }) }));
const jsonMatch: ContentMatchResult = {
  plugin_id: 'json-formatter',
  feature_code: 'format',
  match_type: 'regex',
  label: 'Format JSON',
  plugin_name: 'JSON Formatter',
  plugin_icon: 'braces',
};
let pinia: ReturnType<typeof createPinia>;
beforeEach(() => {
  pinia = createPinia();
  setActivePinia(pinia);
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.mocked(searchItems).mockReset().mockResolvedValue([]);
  vi.mocked(matchContentAll).mockReset().mockResolvedValue([jsonMatch]);
});
afterEach(() => {
  disposePinia(pinia);
  vi.useRealTimers();
});

function deferredMatches() {
  let resolve!: (value: ContentMatchResult[]) => void;
  const promise = new Promise<ContentMatchResult[]>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('launcher content search', () => {
  it.each(['{\n  "name": "Fasty"\n}', '[{"name":"Fasty"}]'])(
    '唤醒自动填入 JSON 后推荐功能，并向插件传递原文：%s',
    async (text) => {
      vi.mocked(getClipboardHistory).mockResolvedValue([
        {
          id: 1,
          content: text,
          content_type: 'text',
          source_app: null,
          is_pinned: false,
          is_favorited: false,
          created_at: new Date().toISOString(),
        },
      ]);
      useSettingsStore().autoPasteSearch = '5000';
      const store = useSearchStore();
      const autoPaste = useLauncherAutoPasteClear({
        route: { path: '/' } as never,
        focusSearchInput: vi.fn(),
        clearLauncherState: vi.fn(),
        eventUnlisteners: [],
      });
      await autoPaste.tryAutoPaste();
      await vi.advanceTimersByTimeAsync(200);
      expect(store.query).toBe(text);
      expect(matchContentAll).toHaveBeenCalledWith(text);
      expect(store.results[0]).toMatchObject({
        plugin_id: 'json-formatter',
        content_match: { text, feature_code: 'format', match_type: 'regex' },
      });
      const router = { push: vi.fn() };
      const clear = vi.fn();
      const activation = useLauncherActivation({
        router: router as never,
        handleImageAction: vi.fn(),
        clearLauncherState: clear,
      });
      await activation.activateItem(store.results[0]);
      expect(openPluginPage).toHaveBeenCalledWith(router, 'json-formatter', {
        command: 'format',
        matchType: 'regex',
        text,
        initialContent: text,
      });
      expect(clear).toHaveBeenCalledOnce();
    },
  );

  it('内容匹配较慢时普通关键词结果先显示，随后去重并优先显示精确匹配', async () => {
    const pending = deferredMatches();
    vi.mocked(matchContentAll).mockReturnValueOnce(pending.promise);
    vi.mocked(searchItems).mockResolvedValue([
      {
        id: 'json-formatter',
        plugin_id: 'json-formatter',
        title: 'JSON',
        subtitle: '',
        icon: 'braces',
        keywords: [],
        score: 100,
        item_type: 'plugin',
      },
    ]);
    const store = useSearchStore();
    store.query = 'json';
    await vi.advanceTimersByTimeAsync(200);
    expect(store.results).toHaveLength(1);
    expect(store.results[0].title).toBe('JSON');
    pending.resolve([jsonMatch, jsonMatch, { ...jsonMatch, plugin_id: 'memo', match_type: 'over' }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.results).toHaveLength(1);
    expect(store.results[0].content_match?.text).toBe('json');
  });

  it('内容匹配先返回时也不被较晚的关键词结果覆盖', async () => {
    let finish!: (value: Awaited<ReturnType<typeof searchItems>>) => void;
    vi.mocked(searchItems).mockReturnValueOnce(
      new Promise((r) => {
        finish = r;
      }),
    );
    const store = useSearchStore();
    store.query = 'json';
    await vi.advanceTimersByTimeAsync(200);
    expect(store.results[0]?.content_match).toBeDefined();
    finish([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.results[0]?.content_match).toBeDefined();
  });

  it('开始新输入时防抖窗口内保留旧识别项，重新搜索前移除并丢弃迟到响应', async () => {
    const store = useSearchStore();
    store.query = '{}';
    await vi.advanceTimersByTimeAsync(200);
    expect(store.results[0]?.content_match).toBeDefined();
    const pending = deferredMatches();
    vi.mocked(matchContentAll).mockReturnValueOnce(pending.promise);
    store.query = '[]';
    // 防抖窗口内旧识别项保留，避免快速输入时结果区闪动
    expect(store.results.some(x => x.content_match)).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    store.clearSearch();
    pending.resolve([jsonMatch]);
    await vi.advanceTimersByTimeAsync(200);
    expect(store.query).toBe('');
    expect(store.results).toEqual([]);
  });

  it('长 JSON 只走后台内容匹配，不执行无意义的关键词模糊搜索', async () => {
    const store = useSearchStore();
    store.query = JSON.stringify({ text: 'x'.repeat(200_000) });
    await vi.advanceTimersByTimeAsync(200);
    expect(matchContentAll).toHaveBeenCalledOnce();
    expect(searchItems).not.toHaveBeenCalled();
    expect(store.results[0]?.plugin_id).toBe('json-formatter');
  });

  it('匹配失败保留关键词结果，普通文本的泛匹配不挤占搜索列表', async () => {
    vi.mocked(matchContentAll).mockRejectedValueOnce(new Error('synthetic match failure'));
    const item = {
      id: 'app',
      plugin_id: null,
      title: 'App',
      subtitle: '',
      icon: 'app',
      keywords: [],
      score: 100,
      item_type: 'app' as const,
    };
    vi.mocked(searchItems).mockResolvedValue([item]);
    const store = useSearchStore();
    store.query = 'App';
    await vi.advanceTimersByTimeAsync(200);
    expect(store.results).toEqual([item]);
    vi.mocked(matchContentAll).mockResolvedValue([{ ...jsonMatch, match_type: 'over' }]);
    store.query = 'ordinary words';
    await vi.advanceTimersByTimeAsync(200);
    expect(store.results).toEqual([item]);
  });
});
