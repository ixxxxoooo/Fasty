import { createPinia, setActivePinia } from 'pinia';
// @author ixxxxoooo
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSearchStore } from '../search';

/** Mock Tauri search 接口 */
vi.mock('@/services/tauri', () => ({
  searchItems: vi.fn(),
  matchContentAll: vi.fn().mockResolvedValue([]),
  calculate: vi.fn().mockResolvedValue({ success: false }),
  convertUnits: vi.fn().mockResolvedValue(null),
  dictLookup: vi.fn().mockResolvedValue(null),
}));

function mockItem(id: string) {
  return {
    id,
    title: id,
    subtitle: '',
    icon: 'plugin',
    item_type: 'plugin' as const,
    keywords: [],
    score: 100,
    plugin_id: id,
  };
}

describe('useSearchStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** 测试初始状态 */
  it('初始状态应正确', () => {
    const store = useSearchStore();

    expect(store.query).toBe('');
    expect(store.results).toEqual([]);
    expect(store.selectedIndex).toBe(0);
    expect(store.isLoading).toBe(false);
  });

  /** 测试 query 更新触发搜索 */
  it('更新 query 应触发防抖搜索', async () => {
    const { searchItems } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([mockItem('json')]);
    const store = useSearchStore();

    store.query = 'json';
    await vi.advanceTimersByTimeAsync(200);

    expect(searchItems).toHaveBeenCalledTimes(1);
    expect(searchItems).toHaveBeenCalledWith('json');
    expect(store.results).toHaveLength(1);
    expect(store.results[0].id).toBe('json');
  });

  /** 测试防抖合并：快速连续输入只触发一次请求 */
  it('连续输入应合并为一次搜索请求', async () => {
    const { searchItems } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([mockItem('final')]);
    const store = useSearchStore();

    store.query = 'a';
    await vi.advanceTimersByTimeAsync(10);
    store.query = 'ab';
    await vi.advanceTimersByTimeAsync(10);
    store.query = 'abc';
    await vi.advanceTimersByTimeAsync(200);

    expect(searchItems).toHaveBeenCalledTimes(1);
    expect(searchItems).toHaveBeenCalledWith('abc');
  });

  /** 测试竞态：过期响应应被丢弃 */
  it('过期请求响应不应覆盖最新结果', async () => {
    const { searchItems } = await import('@/services/tauri');
    const mock = searchItems as unknown as ReturnType<typeof vi.fn>;
    let resolveFirst!: (v: unknown) => void;
    mock.mockReturnValueOnce(new Promise(r => (resolveFirst = r)));
    mock.mockResolvedValue([mockItem('latest')]);
    const store = useSearchStore();

    // 第一次查询（慢响应）
    store.query = 'old';
    await vi.advanceTimersByTimeAsync(200);
    // 第二次查询（快响应）
    store.query = 'new';
    await vi.advanceTimersByTimeAsync(200);
    // 慢响应后到
    resolveFirst([mockItem('stale')]);
    await vi.advanceTimersByTimeAsync(0);

    expect(mock).toHaveBeenCalledTimes(2);
    expect(store.results[0].id).toBe('latest');
  });

  /** 测试防抖窗口内保留旧内容结果，避免输入过快闪动 */
  it('防抖窗口内保留旧内容结果，仅在重新搜索前撤销过期快照', async () => {
    const { searchItems, matchContentAll } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    let callCount = 0;
    (matchContentAll as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      callCount++;
      return callCount === 1
        ? [
            {
              plugin_id: 'color-compare',
              feature_code: 'compare',
              plugin_name: '颜色对比',
              label: '识别颜色代码',
              plugin_icon: 'palette',
              match_type: 'regex',
            },
          ]
        : [];
    });
    const store = useSearchStore();

    store.query = '#38b';
    await vi.advanceTimersByTimeAsync(200);
    expect(store.results.some(item => item.content_match)).toBe(true);

    // 快速继续输入：防抖窗口内旧内容结果应保留，不闪动
    store.query = '#38bd';
    await vi.advanceTimersByTimeAsync(50);
    expect(store.results.some(item => item.content_match)).toBe(true);

    // 防抖到期执行新搜索：过期内容快照被撤销，旧结果被新结果替换
    await vi.advanceTimersByTimeAsync(200);
    expect(store.results.some(item => item.content_match)).toBe(false);
  });

  /** 测试 initSearch 加载默认列表 */
  it('initSearch 应加载默认列表', async () => {
    const { searchItems } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([mockItem('default')]);
    const store = useSearchStore();

    await store.initSearch();

    expect(searchItems).toHaveBeenCalledWith('');
    expect(store.results[0].id).toBe('default');
  });

  /** 从插件页返回时 query 仍在，initSearch 应按当前 query 重新搜索 */
  it('initSearch 在保留 query 时应重新搜索而不是空结果', async () => {
    const { searchItems } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([mockItem('flip-clock')]);
    const store = useSearchStore();

    store.query = '时钟';
    store.results = [];
    await store.initSearch();

    expect(searchItems).toHaveBeenCalledWith('时钟');
    expect(store.results).toHaveLength(1);
    expect(store.results[0].id).toBe('flip-clock');
  });

  /** 测试 clearSearch 重置状态并重新加载 */
  it('clearSearch 应清空 query 并恢复默认列表', async () => {
    const { searchItems } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([mockItem('default')]);
    const store = useSearchStore();

    store.query = 'abc';
    await vi.advanceTimersByTimeAsync(200);
    expect(store.results[0].id).toBe('default');
    store.selectedIndex = 1;

    store.clearSearch();
    await vi.advanceTimersByTimeAsync(200);

    expect(store.query).toBe('');
    expect(store.selectedIndex).toBe(0);
    // 空查询重新加载默认列表
    expect(searchItems).toHaveBeenLastCalledWith('');
    expect(store.results[0].id).toBe('default');
  });

  /** 测试 selectNext */
  it('selectNext 应选中下一项', () => {
    const store = useSearchStore();
    store.results = [mockItem('a'), mockItem('b')];

    store.selectNext();
    expect(store.selectedIndex).toBe(1);

    store.selectNext();
    expect(store.selectedIndex).toBe(1);
  });

  /** 测试 selectPrev */
  it('selectPrev 应选中上一项', () => {
    const store = useSearchStore();
    store.results = [mockItem('a'), mockItem('b')];
    store.selectedIndex = 1;

    store.selectPrev();
    expect(store.selectedIndex).toBe(0);

    store.selectPrev();
    expect(store.selectedIndex).toBe(0);
  });

  /** 测试剪贴板内容不推送到列表 */
  it('搜索时不应将剪贴板内容推送到 pushResults', async () => {
    const { searchItems } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([mockItem('result')]);
    const store = useSearchStore();

    store.query = 'hello world';
    await vi.advanceTimersByTimeAsync(500);

    // pushResults 中不应包含任何剪贴板项
    expect(store.pushResults.some(item => item.id.startsWith('__clip_'))).toBe(false);
  });

  /** 测试输入英文单词时 push 词典结果并置顶 */
  it('输入英文单词并查到释义时应将词典定义置顶 push 到 pushResults', async () => {
    const { searchItems, dictLookup } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (dictLookup as ReturnType<typeof vi.fn>).mockResolvedValue({
      word: 'apple',
      phonetic: 'ˈæpl',
      brief_cn: 'n. 苹果',
      definition: 'noun 苹果 píngguǒ',
    });

    const store = useSearchStore();
    store.query = 'apple';
    await vi.advanceTimersByTimeAsync(200);

    expect(dictLookup).toHaveBeenCalledWith('apple');
    expect(store.pushResults).toHaveLength(1);
    expect(store.pushResults[0].id).toBe('__dict_result__:apple');
    expect(store.pushResults[0].title).toContain('apple');
    expect(store.pushResults[0].title).toContain('/ˈæpl/');
    expect(store.pushResults[0].subtitle).toBe('n. 苹果');
    // >= 500，展示层（useLauncherDisplay）会将高分 push 置于关键词结果之前
    expect(store.pushResults[0].score).toBeGreaterThanOrEqual(500);
  });

  /** 测试普通中文输入时不应自动 push 词典结果 */
  it('普通中文输入时不应自动 push 词典结果（避免打扰常规应用搜索）', async () => {
    const { searchItems, dictLookup } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (dictLookup as ReturnType<typeof vi.fn>).mockClear();

    const store = useSearchStore();
    store.query = '苹果';
    await vi.advanceTimersByTimeAsync(200);

    expect(dictLookup).not.toHaveBeenCalled();
    expect(store.pushResults).toHaveLength(0);
  });

  /** 测试显式前缀输入时应置顶 push 词典结果 */
  it('带有显式前缀（如 ?苹果 或 ?apple）时应置顶 push 词典结果', async () => {
    const { searchItems, dictLookup } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (dictLookup as ReturnType<typeof vi.fn>).mockResolvedValue({
      word: 'apple',
      phonetic: 'ˈæpl',
      brief_cn: 'n. 苹果',
      definition: 'noun 苹果 píngguǒ',
    });

    const store = useSearchStore();
    store.query = '?苹果';
    await vi.advanceTimersByTimeAsync(200);

    expect(dictLookup).toHaveBeenCalledWith('苹果');
    expect(store.pushResults).toHaveLength(1);
    expect(store.pushResults[0].score).toBe(1000);
    expect(store.pushResults[0].subtitle).toBe('n. 苹果');
  });

  /** 测试中文单位换算也应触发 convertUnits */
  it('输入中文单位换算时应触发 convertUnits', async () => {
    const { searchItems, convertUnits } = await import('@/services/tauri');
    (searchItems as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (convertUnits as ReturnType<typeof vi.fn>).mockResolvedValue({
      input: '10公里',
      from_val: 10,
      from_unit: '千米',
      results: ['6.213712 英里'],
    });

    const store = useSearchStore();
    store.query = '10公里';
    await vi.advanceTimersByTimeAsync(200);

    expect(convertUnits).toHaveBeenCalledWith('10公里');
    const item = store.pushResults.find(i => i.id === '__convert_result__');
    expect(item).toBeTruthy();
    expect(item!.title).toContain('英里');
  });
});
